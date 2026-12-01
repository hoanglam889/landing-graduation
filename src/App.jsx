import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Camera,
  Check,
  Clock3,
  Flower2,
  GraduationCap,
  Heart,
  LoaderCircle,
  MapPin,
  Send,
  ScrollText,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  X,
} from "lucide-react";

const EVENT_DATE = "Thứ Sáu, ngày 04 tháng 12 năm 2026";
const MAPS_URL =
  "https://maps.google.com/?q=Tr%C6%B0%E1%BB%9Dng+%C4%90%E1%BA%A1i+h%E1%BB%8Dc+C%C3%B4ng+ngh%E1%BB%87+S%C3%A0i+G%C3%B2n+180+Cao+L%E1%BB%97";
const MAPS_EMBED_URL =
  "https://maps.google.com/maps?q=Tr%C6%B0%E1%BB%9Dng%20%C4%90%E1%BA%A1i%20h%E1%BB%8Dc%20C%C3%B4ng%20ngh%E1%BB%87%20S%C3%A0i%20G%C3%B2n%2C%20180%20Cao%20L%E1%BB%97&t=&z=15&ie=UTF8&iwloc=&output=embed";
const COOLDOWN_SECONDS = 30;
const COOLDOWN_KEY = "graduation-wish-last-sent";
const MAX_IMAGE_BYTES = 150_000;
const ADMIN_SESSION_KEY = "graduation-admin-key";
const FOOTER_MESSAGE = "5 năm học với không ít khó khăn, có những lúc tưởng chừng muốn dừng lại, nhưng nhờ sự đồng hành và những lời động viên của mọi người, cuối cùng Lâm cũng đã đi đến ngày hôm nay. Cảm ơn mọi người rất nhiều vì đã là một phần trong hành trình này.";

const SCHEDULE = [
  {
    time: "07:00 – 07:30",
    title: "Đón khách & Check-in",
    detail: "Chụp ảnh lưu niệm tại sảnh",
  },
  {
    time: "08:30 – 11:30",
    title: "Nghi thức Lễ Tốt Nghiệp",
    detail: "Cùng chứng kiến khoảnh khắc đáng nhớ",
  },
  {
    time: "11:30 – 12:00",
    title: "Chụp ảnh kỷ niệm",
    detail: "Cùng gia đình & bạn bè",
  },
];

async function compressImage(file) {
  const image = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 800 / image.width);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Trình duyệt không thể xử lý ảnh này.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.75);
      });
      if (!blob) throw new Error("Không thể nén ảnh. Vui lòng chọn ảnh khác.");
      if (blob.size < MAX_IMAGE_BYTES) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error("Không thể đọc ảnh đã nén."));
          reader.readAsDataURL(blob);
        });
      }
      scale *= 0.85;
    }
    throw new Error("Ảnh quá lớn để nén dưới 150 KB. Vui lòng chọn ảnh khác.");
  } finally {
    image.close();
  }
}

async function readApiResponse(response, fallbackMessage) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(fallbackMessage);
  }
  if (!response.ok) throw new Error(data.error || fallbackMessage);
  return data;
}

function getCooldownRemaining() {
  const sentAt = Number(window.localStorage.getItem(COOLDOWN_KEY));
  if (!sentAt || !Number.isFinite(sentAt)) return 0;
  return Math.max(0, COOLDOWN_SECONDS - Math.ceil((Date.now() - sentAt) / 1000));
}

function EnvelopeArtwork() {
  return (
    <div className="envelope-art" aria-hidden="true">
      <Sparkles className="sparkle sparkle-one" size={19} />
      <Star className="sparkle sparkle-two" size={12} />
      <Star className="sparkle sparkle-three" size={15} />
      <Sparkles className="sparkle sparkle-four" size={13} />
      <div className="envelope">
        <div className="envelope-flap">
          <Heart className="envelope-heart" size={20} fill="currentColor" />
        </div>
        <div className="envelope-fold envelope-fold-left" />
        <div className="envelope-fold envelope-fold-right" />
        <div className="envelope-fold envelope-fold-bottom" />
      </div>
    </div>
  );
}

function SectionHeading({ eyebrow, title, icon: Icon }) {
  return (
    <div className="section-heading">
      <div className="heading-icon">
        <Icon size={17} strokeWidth={1.6} />
      </div>
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      <span className="heading-rule" />
    </div>
  );
}

function App() {
  const [isOpen, setIsOpen] = useState(false);
  const [isAdminMode, setIsAdminMode] = useState(
    () => new URLSearchParams(window.location.search).get("admin") === "true",
  );
  const [adminKey, setAdminKey] = useState(() => {
    const adminRequested = new URLSearchParams(window.location.search).get("admin") === "true";
    return adminRequested ? window.sessionStorage.getItem(ADMIN_SESSION_KEY) || "" : "";
  });
  const [adminInput, setAdminInput] = useState(() => {
    const adminRequested = new URLSearchParams(window.location.search).get("admin") === "true";
    return adminRequested ? window.sessionStorage.getItem(ADMIN_SESSION_KEY) || "" : "";
  });
  const [adminError, setAdminError] = useState("");
  const [deletingWishId, setDeletingWishId] = useState(null);
  const [wishes, setWishes] = useState([]);
  const [isLoadingWishes, setIsLoadingWishes] = useState(true);
  const [wishError, setWishError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(getCooldownRemaining);
  const [sent, setSent] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const imageInputRef = useRef(null);

  useEffect(() => {
    if (!selectedImage) return undefined;
    return () => URL.revokeObjectURL(selectedImage.previewUrl);
  }, [selectedImage]);

  useEffect(() => {
    if (!lightboxImage) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function closeOnEscape(event) {
      if (event.key === "Escape") setLightboxImage(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [lightboxImage]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCooldown(getCooldownRemaining());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadWishes() {
      setIsLoadingWishes(true);
      setWishError("");
      try {
        const response = await fetch("/api/wishes", { signal: controller.signal });
        const data = await readApiResponse(
          response,
          "Không thể tải lời chúc lúc này. Vui lòng thử lại sau.",
        );
        setWishes(Array.isArray(data.wishes) ? data.wishes : []);
      } catch (error) {
        if (error.name !== "AbortError") {
          setWishError(error.message || "Không thể tải lời chúc lúc này.");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingWishes(false);
      }
    }
    loadWishes();
    return () => controller.abort();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || cooldown > 0) return;
    const form = event.currentTarget;
    setFormError("");
    setSent(false);
    const formData = new FormData(form);
    const senderName = String(formData.get("sender_name") || "").trim();
    const message = String(formData.get("message") || "").trim();
    if (!senderName || senderName.length > 100 || !message || message.length > 500) {
      setFormError("Vui lòng nhập tên (tối đa 100 ký tự) và lời chúc (tối đa 500 ký tự).");
      return;
    }

    setIsSubmitting(true);
    try {
      const imageData = selectedImage ? await compressImage(selectedImage.file) : null;
      const response = await fetch("/api/wishes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: senderName,
          message,
          image_data: imageData,
          website: String(formData.get("website") || ""),
        }),
      });
      const data = await readApiResponse(
        response,
        "Không thể gửi lời chúc lúc này. Vui lòng thử lại sau.",
      );
      if (data.wish) setWishes((current) => [data.wish, ...current].slice(0, 100));
      window.localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
      setCooldown(COOLDOWN_SECONDS);
      setSent(true);
      form.reset();
      setSelectedImage(null);
    } catch (error) {
      setFormError(error.message || "Không thể gửi lời chúc lúc này. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleAdminLogin(event) {
    event.preventDefault();
    if (!adminInput) return;
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, adminInput);
    setAdminKey(adminInput);
    setAdminError("");
  }

  function handleAdminExit() {
    window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setAdminKey("");
    setAdminInput("");
    setAdminError("");
    setIsAdminMode(false);

    const url = new URL(window.location.href);
    url.searchParams.delete("admin");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }

  async function handleDeleteWish(wish) {
    if (!adminKey || !window.confirm("Xóa lời chúc này?")) return;
    setAdminError("");
    setDeletingWishId(String(wish.id));

    try {
      const response = await fetch(`/api/wishes?id=${encodeURIComponent(wish.id)}`, {
        method: "DELETE",
        headers: { "x-admin-key": adminKey },
      });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error("Không thể xóa lời chúc lúc này. Vui lòng thử lại sau.");
      }

      if (response.status === 401) {
        window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
        setAdminKey("");
        setAdminInput("");
        setAdminError(data.error || "Sai mật khẩu quản trị!");
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || "Không thể xóa lời chúc lúc này. Vui lòng thử lại sau.");
      }
      setWishes((current) => current.filter((item) => String(item.id) !== String(wish.id)));
    } catch (error) {
      setAdminError(error.message || "Không thể xóa lời chúc lúc này. Vui lòng thử lại sau.");
    } finally {
      setDeletingWishId(null);
    }
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFormError("Vui lòng chọn một tệp hình ảnh hợp lệ.");
      event.target.value = "";
      return;
    }
    setFormError("");
    setSelectedImage({ file, previewUrl: URL.createObjectURL(file) });
  }

  function removeSelectedImage() {
    setSelectedImage(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  return (
    <main className="min-h-screen bg-[#EFECE6] px-4 py-8 sm:py-12">
      <div className="invitation-card mx-auto max-w-md overflow-hidden rounded-[28px] bg-paper shadow-xl">
        <div className={`cover-screen ${isOpen ? "cover-screen-open" : ""}`}>
          <div className="cover-topline"><span>AN INVITATION TO CELEBRATE</span></div>
          <div className="cover-content">
            <EnvelopeArtwork />
            <p className="cover-kicker">THƯ MỜI THAM DỰ</p>
            <h1 className="cover-title">LỄ TỐT NGHIỆP</h1>
            <span className="cover-of">của</span>
            <p className="cover-name">HOÀNG LÂM</p>
            <div className="cover-date"><span /> 04 · 12 · 2026 <span /></div>
            <button className="open-button" onClick={() => setIsOpen(true)}>
              Mở thiệp <ArrowRight size={17} />
            </button>
            <p className="cover-hint">Một cột mốc mới, một niềm vui muốn sẻ chia</p>
          </div>
          <div className="cover-bottomline"><span>SAIGON · VIETNAM</span><span>EST. MMXXVI</span></div>
        </div>

        <article className="invitation-body">
          <header className="invite-header">
            <div className="header-topbar">
              <span className="header-topbar-dash" />
              <GraduationCap size={24} strokeWidth={1.5} />
              <span className="header-topbar-dash" />
            </div>
            <div className="header-ornament" aria-hidden="true">
              <Flower2 size={19} />
              <span>✦</span>
              <Ticket size={17} />
              <span>✦</span>
              <Flower2 size={19} />
            </div>
            <div className="header-copy">
              <p className="eyebrow">TRÂN TRỌNG KÍNH MỜI</p>
              <h2>Thư mời tham dự</h2>
              <h1>Lễ Tốt Nghiệp</h1>
              <p className="header-of">của</p>
              <p className="header-name">Hoàng Lâm</p>
              <p className="header-description">
                Phan Huỳnh Hoàng Lâm<br />
                <span>Tân Kỹ sư Công nghệ Thông tin</span><br />
                <span>Đại học Công nghệ Sài Gòn · STU</span>
              </p>
            </div>
            <div className="portrait-wrap">
              <div className="portrait-cap-badge" aria-hidden="true">
                <GraduationCap size={16} strokeWidth={1.7} />
              </div>
              {!avatarFailed ? (
                <img
                  src="/avatar.png"
                  alt="Chân dung Hoàng Lâm"
                  className="portrait"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="portrait portrait-fallback" aria-label="Ảnh chân dung Hoàng Lâm">
                  <GraduationCap size={52} strokeWidth={1} />
                  <span>Ảnh chân dung</span>
                  <small>Thêm tệp public/avatar.jpg</small>
                </div>
              )}
              <div className="graduation-stamp">
                <span>CLASS OF</span>
                <strong>2026</strong>
                <span>GRADUATION</span>
              </div>
              <div className="portrait-caption"><span>04.12.2026</span><span>•</span><span>STU, SÀI GÒN</span></div>
            </div>
            <div className="invite-intro">
              <Heart size={15} fill="currentColor" />
              <p>Sự hiện diện của bạn sẽ làm ngày vui này thêm trọn vẹn.</p>
            </div>
          </header>

          <section className="content-section schedule-section">
            <SectionHeading eyebrow="HẸN BẠN TẠI ĐÂY" title="Thời gian & lịch trình" icon={Clock3} />
            <div className="event-date">
              <CalendarDays size={17} />
              <span>{EVENT_DATE}</span>
            </div>
            <div className="timeline">
              {SCHEDULE.map((item, index) => (
                <div className="timeline-item" key={item.time}>
                  <div className="timeline-marker">{String(index + 1).padStart(2, "0")}</div>
                  <div className="timeline-content">
                    <p className="timeline-time">{item.time}</p>
                    <h3>{item.title}</h3>
                    <p className="timeline-detail">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="venue-card">
              <div className="venue-title">
                <span className="venue-icon"><MapPin size={18} /></span>
                <div><p className="eyebrow">ĐỊA ĐIỂM</p><h3>Trường Đại học Công nghệ Sài Gòn (STU)</h3></div>
              </div>
              <p className="venue-address">180 Cao Lỗ, Phường 4, Quận 8, TP. Hồ Chí Minh</p>
              <a className="maps-link" href={MAPS_URL} target="_blank" rel="noreferrer">
                Mở Google Maps <ArrowRight size={15} />
              </a>
              <iframe
                className="map-frame"
                title="Bản đồ Trường Đại học Công nghệ Sài Gòn"
                src={MAPS_EMBED_URL}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
          </section>

          <section className="content-section wishes-section">
            <SectionHeading eyebrow="GỬI MỘT CHÚT YÊU THƯƠNG" title="Gửi lời chúc tới Hoàng Lâm" icon={Heart} />
            <p className="form-intro">Lâm rất mong được đọc những lời nhắn từ bạn.</p>
            <form className="wish-form" onSubmit={handleSubmit}>
              <label htmlFor="sender-name">Tên của bạn <span>*</span></label>
              <input
                id="sender-name"
                name="sender_name"
                type="text"
                maxLength={100}
                autoComplete="name"
                placeholder="Tên bạn là..."
                required
              />
              <label htmlFor="wish-message">Lời chúc <span>*</span></label>
              <textarea
                id="wish-message"
                name="message"
                maxLength={500}
                rows={4}
                placeholder="Viết lời chúc của bạn tại đây..."
                required
              />
              <label className="image-upload-label" htmlFor="wish-image">
                Đính kèm ảnh kỷ niệm (tùy chọn)
              </label>
              <input
                ref={imageInputRef}
                id="wish-image"
                className="image-file-input"
                type="file"
                accept="image/*"
                onChange={handleImageChange}
              />
              <label className="image-picker-button" htmlFor="wish-image">
                Chọn ảnh
              </label>
              {selectedImage && (
                <div className="image-preview">
                  <img src={selectedImage.previewUrl} alt="Xem trước ảnh đính kèm" />
                  <button
                    className="remove-image-button"
                    type="button"
                    onClick={removeSelectedImage}
                    aria-label="Xóa ảnh đã chọn"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              <input
                className="honeypot"
                type="text"
                name="website"
                tabIndex="-1"
                autoComplete="off"
                aria-hidden="true"
              />
              {formError && <p className="form-feedback form-error" role="alert">{formError}</p>}
              {sent && <p className="form-feedback form-success" role="status"><Check size={15} /> Lời chúc của bạn đã được gửi. Cảm ơn bạn!</p>}
              <button
                className="submit-button"
                type="submit"
                disabled={isSubmitting || cooldown > 0}
              >
                {isSubmitting ? <LoaderCircle className="spin" size={17} /> : <Send size={16} />}
                {isSubmitting ? "Đang gửi..." : cooldown > 0 ? `Vui lòng đợi ${cooldown} giây` : "Gửi lời chúc"}
              </button>
              <p className="form-note">Bạn có thể gửi lời chúc tiếp theo sau 30 giây.</p>
            </form>
          </section>

          <section className="content-section guestbook-section">
            {isAdminMode && (
              <div className="admin-panel">
                <div className="admin-panel-heading">
                  <p className="eyebrow">QUẢN TRỊ SỔ LƯU BÚT</p>
                  <button className="admin-exit-button" type="button" onClick={handleAdminExit}>
                    Thoát Admin
                  </button>
                </div>
                {adminKey ? (
                  <p className="admin-unlocked">Đã mở khóa quản trị. Có thể xóa lời chúc không phù hợp.</p>
                ) : (
                  <form className="admin-login-form" onSubmit={handleAdminLogin}>
                    <label htmlFor="admin-key">Mật khẩu Admin</label>
                    <div className="admin-login-controls">
                      <input
                        id="admin-key"
                        type="password"
                        autoComplete="current-password"
                        value={adminInput}
                        onChange={(event) => setAdminInput(event.target.value)}
                        required
                      />
                      <button type="submit">Đăng nhập</button>
                    </div>
                  </form>
                )}
                {adminError && <p className="admin-error" role="alert">{adminError}</p>}
              </div>
            )}
            <SectionHeading eyebrow="NHỮNG LỜI NHẮN THÂN THƯƠNG" title="Sổ lưu bút" icon={Sparkles} />
            {isLoadingWishes ? (
              <div className="guestbook-state"><LoaderCircle className="spin" size={20} /> Đang tải lời chúc...</div>
            ) : wishError ? (
              <div className="guestbook-state guestbook-error" role="alert">{wishError}</div>
            ) : wishes.length === 0 ? (
              <div className="guestbook-empty">
                <Heart size={22} />
                <p>Chưa có lời chúc nào. Hãy là người đầu tiên gửi lời nhắn nhé!</p>
                <a href="#wish-message">Gửi lời chúc <ArrowDown size={14} /></a>
              </div>
            ) : (
              <div className="wish-list columns-2 gap-3 space-y-3">
                {wishes.map((wish, index) => (
                  <article
                    className={`wish-card break-inside-avoid ${["wish-tilt-left", "wish-tilt-right", "wish-tilt-flat"][index % 3]} ${isAdminMode && adminKey ? "wish-card-admin" : ""}`}
                    key={wish.id}
                  >
                    {isAdminMode && adminKey && (
                      <button
                        className="delete-wish-button"
                        type="button"
                        disabled={deletingWishId === String(wish.id)}
                        onClick={() => handleDeleteWish(wish)}
                        aria-label={`Xóa lời chúc của ${wish.sender_name}`}
                        title="Xóa lời chúc"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    {wish.image_data && (
                      <button
                        className="wish-photo-button"
                        type="button"
                        onClick={() => setLightboxImage(wish.image_data)}
                        aria-label={`Phóng to ảnh kỷ niệm của ${wish.sender_name}`}
                      >
                        <img className="wish-photo" src={wish.image_data} alt={`Ảnh kỷ niệm từ ${wish.sender_name}`} loading="lazy" />
                      </button>
                    )}
                    <p className="wish-message">{wish.message}</p>
                    <div className="wish-card-meta">
                      <h3>{wish.sender_name}</h3>
                      <time>
                        {new Date(wish.created_at).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <footer className="invite-footer">
            <div className="footer-thank-card">
              <div className="footer-card-inner">
                <Sparkles className="footer-sparkle" size={17} strokeWidth={1.4} />
                <p className="footer-message">{FOOTER_MESSAGE}</p>
                <span className="footer-signoff">Thân mến, Hoàng Lâm</span>
              </div>
              <div className="footer-graduation-seal" aria-label="Dấu mộc Graduation">
                <GraduationCap size={16} strokeWidth={1.6} />
                <span>GRADUATION</span>
              </div>
            </div>

            <div className="footer-wave-area" aria-hidden="true">
              <svg className="footer-wave" viewBox="0 0 360 58" preserveAspectRatio="none">
                <path d="M0 34 C45 10 74 52 116 29 C158 6 200 48 242 25 C284 4 321 43 360 19" />
              </svg>
              <GraduationCap className="footer-wave-icon footer-wave-icon-1" size={14} />
              <Flower2 className="footer-wave-icon footer-wave-icon-2" size={13} />
              <ScrollText className="footer-wave-icon footer-wave-icon-3" size={14} />
              <Camera className="footer-wave-icon footer-wave-icon-4" size={13} />
              <Star className="footer-wave-icon footer-wave-icon-5" size={11} fill="currentColor" />
              <Sparkles className="footer-wave-icon footer-wave-icon-6" size={12} />
            </div>

            <div className="footer-bottom">
              <span>WITH LOVE</span>
              <span className="footer-bottom-diamond">✦</span>
              <span>04 · XII · MMXXVI</span>
            </div>
          </footer>
        </article>
      </div>
      {lightboxImage && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Ảnh kỷ niệm phóng to"
          onClick={() => setLightboxImage(null)}
        >
          <button
            className="lightbox-close"
            type="button"
            aria-label="Đóng ảnh"
            onClick={() => setLightboxImage(null)}
          >
            <X size={21} />
          </button>
          <img
            src={lightboxImage}
            alt="Ảnh kỷ niệm được phóng to"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </main>
  );
}

export default App;
