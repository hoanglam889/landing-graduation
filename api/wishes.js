import { createHash, timingSafeEqual } from "node:crypto";
import mysql from "mysql2/promise";

let pool;
let wishesTableReady;

const CREATE_WISHES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS wishes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sender_name VARCHAR(100) NOT NULL,
  message TEXT NOT NULL,
  image_data MEDIUMTEXT NULL,
  ip_hash VARCHAR(64),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`;

function getPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!pool) {
    const databaseUrl = new URL(process.env.DATABASE_URL);
    pool = mysql.createPool({
      host: databaseUrl.hostname,
      port: Number(databaseUrl.port || 3306),
      user: decodeURIComponent(databaseUrl.username),
      password: decodeURIComponent(databaseUrl.password),
      database: databaseUrl.pathname.slice(1),
      ssl: { rejectUnauthorized: false },
      connectionLimit: 5,
      waitForConnections: true,
      queueLimit: 0,
      charset: "utf8mb4",
    });
  }
  return pool;
}

function ensureWishesTable() {
  if (!wishesTableReady) {
    wishesTableReady = getPool()
      .query(CREATE_WISHES_TABLE_SQL)
      .then(() => undefined)
      .catch((error) => {
        wishesTableReady = undefined;
        throw error;
      });
  }
  return wishesTableReady;
}

function sendJson(res, status, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(payload);
}

function cleanText(value) {
  return value
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .trim();
}

function getClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];
  const firstForwardedIp = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : String(forwardedFor || "").split(",")[0];
  return (firstForwardedIp || req.socket?.remoteAddress || "unknown").trim();
}

function getWishIdFromRequest(req) {
  const queryId = req.query?.id;
  if (queryId !== undefined) {
    return Array.isArray(queryId) ? null : String(queryId);
  }
  return new URL(req.url || "/", "http://localhost").searchParams.get("id");
}

function isAdminAuthorized(req) {
  const expectedKey = process.env.ADMIN_KEY;
  const providedKey = req.headers["x-admin-key"];
  if (!expectedKey || typeof providedKey !== "string") return false;

  const expectedBuffer = Buffer.from(expectedKey);
  const providedBuffer = Buffer.from(providedKey);
  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function formatWish(row) {
  return {
    id: row.id,
    sender_name: row.sender_name,
    message: row.message,
    image_data: row.image_data,
    created_at: row.created_at,
  };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    try {
      await ensureWishesTable();
      const [rows] = await getPool().query(
        "SELECT id, sender_name, message, image_data, created_at FROM wishes ORDER BY created_at DESC, id DESC LIMIT 100",
      );
      return sendJson(res, 200, { wishes: rows.map(formatWish) });
    } catch (error) {
      console.error("Unable to load graduation wishes:", error);
      return sendJson(res, 500, { error: "Không thể tải lời chúc lúc này. Vui lòng thử lại sau." });
    }
  }

  if (req.method === "DELETE") {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: "Sai mật khẩu quản trị!" });
    }

    const rawId = getWishIdFromRequest(req);
    if (!rawId || !/^[1-9]\d*$/.test(rawId)) {
      return sendJson(res, 400, { error: "Mã lời chúc không hợp lệ." });
    }
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id > 2_147_483_647) {
      return sendJson(res, 400, { error: "Mã lời chúc không hợp lệ." });
    }

    try {
      await ensureWishesTable();
      await getPool().execute("DELETE FROM wishes WHERE id = ?", [id]);
      return sendJson(res, 200, { success: true });
    } catch (error) {
      console.error("Unable to delete graduation wish:", error);
      return sendJson(res, 500, { error: "Không thể xóa lời chúc lúc này. Vui lòng thử lại sau." });
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return sendJson(res, 405, { error: "Phương thức không được hỗ trợ." });
  }

  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendJson(res, 400, { error: "Dữ liệu gửi lên không hợp lệ." });
  }

  if (typeof body.website === "string" && body.website.trim()) {
    return sendJson(res, 200, { success: true });
  }

  if (typeof body.sender_name !== "string" || typeof body.message !== "string") {
    return sendJson(res, 400, { error: "Vui lòng nhập tên và lời chúc." });
  }

  const imageData = body.image_data ?? null;
  if (
    imageData !== null &&
    (typeof imageData !== "string" ||
      imageData.length > 300_000 ||
      !/^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(imageData))
  ) {
    return sendJson(res, 400, { error: "Ảnh đính kèm không hợp lệ hoặc vượt quá dung lượng cho phép." });
  }

  const senderName = cleanText(body.sender_name);
  const message = cleanText(body.message);
  if (!senderName || senderName.length > 100 || !message || message.length > 500) {
    return sendJson(res, 400, {
      error: "Tên cần từ 1–100 ký tự và lời chúc cần từ 1–500 ký tự.",
    });
  }

  const ipHash = createHash("sha256").update(getClientIp(req)).digest("hex");
  const lockName = `w:${ipHash.slice(0, 62)}`;
  let connection;
  let hasLock = false;
  try {
    await ensureWishesTable();
    connection = await getPool().getConnection();
    const [lockRows] = await connection.query("SELECT GET_LOCK(?, 5) AS acquired", [lockName]);
    if (lockRows[0]?.acquired !== 1) {
      return sendJson(res, 429, { error: "Bạn gửi hơi nhanh rồi, vui lòng đợi một chút nhé!" });
    }
    hasLock = true;

    const [recentRows] = await connection.execute(
      `SELECT
         SUM(created_at >= NOW() - INTERVAL 10 MINUTE) AS recent_count,
         MAX(created_at) AS last_sent_at,
         MAX(message = ?) AS duplicate_message
       FROM wishes
       WHERE ip_hash = ?`,
      [message, ipHash],
    );
    const recent = recentRows[0];
    const sentTooRecently =
      recent.last_sent_at && Date.now() - new Date(recent.last_sent_at).getTime() < 30_000;
    if (Number(recent.recent_count || 0) >= 3 || sentTooRecently) {
      return sendJson(res, 429, { error: "Bạn gửi hơi nhanh rồi, vui lòng đợi một chút nhé!" });
    }
    if (Number(recent.duplicate_message || 0) === 1) {
      return sendJson(res, 409, { error: "Lời chúc này đã được gửi rồi. Hãy thử một lời nhắn khác nhé!" });
    }

    const [result] = await connection.execute(
      "INSERT INTO wishes (sender_name, message, image_data, ip_hash) VALUES (?, ?, ?, ?)",
      [senderName, message, imageData, ipHash],
    );
    const [insertedRows] = await connection.execute(
      "SELECT id, sender_name, message, image_data, created_at FROM wishes WHERE id = ?",
      [result.insertId],
    );
    return sendJson(res, 201, { success: true, wish: formatWish(insertedRows[0]) });
  } catch (error) {
    console.error("Unable to save graduation wish:", error);
    return sendJson(res, 500, { error: "Không thể gửi lời chúc lúc này. Vui lòng thử lại sau." });
  } finally {
    if (connection) {
      if (hasLock) {
        try {
          await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
        } catch (error) {
          console.error("Unable to release graduation wish rate-limit lock:", error);
        }
      }
      connection.release();
    }
  }
};
