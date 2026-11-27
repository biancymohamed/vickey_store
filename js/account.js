/**
 * Vickey Store - Customer Account, Authentication, Orders, Reviews & Cart (PHP + MySQL)
 */

const ACCOUNT_API = "api";

function escapeAccountHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatAccountDate(dateStr) {
    if (!dateStr) return "-";
    const onlyDate = String(dateStr).split(" ")[0];
    const parts = onlyDate.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
}

function setMsg(el, text, isError = false) {
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("error", isError);
    el.classList.toggle("success", !isError);
}

/* ============================================================
   1. التبديل بأنيميشن ناعم بين تسجيل الدخول وإنشاء الحساب (account.html)
   ============================================================ */
const tabLogin = document.getElementById("tabLogin");
const tabReg = document.getElementById("tabReg");
const loginForm = document.getElementById("login");
const registerForm = document.getElementById("register");
const goReg = document.getElementById("goReg");
const goLogin = document.getElementById("goLogin");
const authSection = document.querySelector(".auth-section");
const tabsContainer = document.querySelector(".tabs");

function switchAuthTab(target) {
    if (!tabLogin || !tabReg || !loginForm || !registerForm) return;
    const isReg = target === "register";

    if (authSection) {
        authSection.style.height = authSection.offsetHeight + "px";
    }

    tabLogin.classList.toggle("active", !isReg);
    tabReg.classList.toggle("active", isReg);
    if (tabsContainer) {
        tabsContainer.classList.toggle("is-register", isReg);
    }

    loginForm.classList.remove("slide-from-left", "slide-from-right");
    registerForm.classList.remove("slide-from-left", "slide-from-right");

    if (isReg) {
        loginForm.classList.add("hidden");
        registerForm.classList.remove("hidden");
        registerForm.classList.add("slide-from-left");
    } else {
        registerForm.classList.add("hidden");
        loginForm.classList.remove("hidden");
        loginForm.classList.add("slide-from-right");
    }

    if (authSection) {
        const targetHeight = authSection.scrollHeight;
        requestAnimationFrame(() => {
            authSection.style.height = targetHeight + "px";
        });
        clearTimeout(authSection._hTimer);
        authSection._hTimer = setTimeout(() => {
            authSection.style.height = "auto";
        }, 420);
    }
}

if (tabLogin) tabLogin.addEventListener("click", () => switchAuthTab("login"));
if (tabReg) tabReg.addEventListener("click", () => switchAuthTab("register"));
if (goReg) goReg.addEventListener("click", () => switchAuthTab("register"));
if (goLogin) goLogin.addEventListener("click", () => switchAuthTab("login"));

/* ============================================================
   2. تسجيل الدخول وإنشاء الحساب عبر api/auth.php
   ============================================================ */
const loginMsg = document.getElementById("loginMsg");
const lEmail = document.getElementById("lEmail");
const lPass = document.getElementById("lPass");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const email = lEmail ? lEmail.value.trim() : "";
        const password = lPass ? lPass.value : "";

        if (!email || !password) {
            setMsg(loginMsg, "يرجى إدخال البريد الإلكتروني وكلمة المرور.", true);
            return;
        }

        try {
            const res = await fetch(`${ACCOUNT_API}/auth.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "login", email, password }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "بيانات الدخول غير صحيحة");
            }
            setMsg(loginMsg, "تم تسجيل الدخول بنجاح، جاري التحويل...", false);
            window.location.replace("login.html");
        } catch (err) {
            setMsg(loginMsg, err.message, true);
        }
    });
}

const regMsg = document.getElementById("regMsg");

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const name = (document.getElementById("rName")?.value || "").trim();
        const email = (document.getElementById("rEmail")?.value || "").trim();
        const phone = (document.getElementById("rPhone")?.value || "").trim();
        const password = document.getElementById("rPass")?.value || "";
        const confirmPassword = document.getElementById("rPass2")?.value || "";

        if (!name || !email || !password || !confirmPassword) {
            setMsg(regMsg, "يرجى ملء جميع الحقول المطلوبة.", true);
            return;
        }
        if (password.length < 6) {
            setMsg(regMsg, "كلمة المرور يجب أن تكون 6 أحرف على الأقل.", true);
            return;
        }
        if (password !== confirmPassword) {
            setMsg(regMsg, "كلمتا المرور غير متطابقتين.", true);
            return;
        }

        try {
            const res = await fetch(`${ACCOUNT_API}/auth.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "register",
                    name,
                    email,
                    phone,
                    password,
                    confirm_password: confirmPassword,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "فشل إنشاء الحساب");
            }
            setMsg(regMsg, "تم إنشاء الحساب بنجاح، جاري التحويل...", false);
            window.location.replace("login.html");
        } catch (err) {
            setMsg(regMsg, err.message, true);
        }
    });
}

/* ============================================================
   3. لوحة تحكم العميل (login.html): طلباتي + تقييماتي + تعديلها
   ============================================================ */
let currentUser = null;
let selectedRating = 5;
let userReviewsCache = [];
let editingReviewId = null;

const stars = document.querySelectorAll(".stars-row span");
function updateStars(rating) {
    stars.forEach((star, index) => {
        if (index < rating) {
            star.textContent = "★";
            star.classList.add("active");
        } else {
            star.textContent = "☆";
            star.classList.remove("active");
        }
    });
}

if (stars.length) {
    updateStars(selectedRating);
    stars.forEach((star, index) => {
        star.addEventListener("click", () => {
            selectedRating = index + 1;
            updateStars(selectedRating);
        });
    });
}

async function loadCurrentUserOrders() {
    const list = document.getElementById("userOrdersList");
    if (!list) return;

    try {
        const res = await fetch(`${ACCOUNT_API}/orders.php?mine=1`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        const json = await res.json();
        const orders = json.success ? (json.data || []) : [];

        if (!orders.length) {
            list.innerHTML = "";
            return;
        }

        list.innerHTML = orders.map((o) => {
            const itemsText = (o.items || [])
                .map((i) => `${escapeAccountHtml(i.product_name)} ×${i.quantity}`)
                .join("، ");
            return `
                <div class="user-order-card">
                    <div class="user-order-top">
                        <span>طلب #${escapeAccountHtml(o.order_code)}</span>
                        <span class="user-order-badge">${escapeAccountHtml(o.status)}</span>
                    </div>
                    <div class="user-order-meta">
                        <div>التاريخ: ${formatAccountDate(o.created_at)} — الإجمالي: <strong>${Number(o.total_amount).toLocaleString("en-US")} جنيه</strong></div>
                        ${itemsText ? `<div>المنتجات: ${itemsText}</div>` : ""}
                    </div>
                </div>
            `;
        }).join("");
    } catch (err) {
        console.error("Load user orders error:", err);
    }
}

async function loadCurrentUserReviews() {
    const list = document.getElementById("userReviewsList");
    if (!list) return;

    try {
        const res = await fetch(`${ACCOUNT_API}/reviews.php?mine=1`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
            throw new Error(json.message || "تعذر تحميل سجل التقييمات");
        }
        userReviewsCache = json.data || [];

        if (!userReviewsCache.length) {
            list.innerHTML = `<p class="empty-reviews-note">لم تقم بإضافة أي تقييمات بعد.</p>`;
            return;
        }

        list.innerHTML = userReviewsCache.map((r) => {
            const isApproved = Number(r.is_approved) === 1;
            const rating = Math.max(1, Math.min(5, Number(r.rating) || 5));
            return `
                <div class="user-review-card">
                    <div class="user-review-top">
                        <span class="user-review-stars">${"★".repeat(rating)}${"☆".repeat(5 - rating)}</span>
                        <span class="review-status-pill ${isApproved ? "is-published" : "is-pending"}">
                            ${isApproved ? "منشور" : "قيد المراجعة"}
                        </span>
                    </div>
                    <p class="user-review-comment">${escapeAccountHtml(r.comment)}</p>
                    <div class="user-review-footer">
                        <span>${formatAccountDate(r.created_at)}</span>
                        <button type="button" class="btn-edit-review" onclick="startEditUserReview(${r.id})">تعديل</button>
                    </div>
                </div>
            `;
        }).join("");
    } catch (err) {
        console.error("Load user reviews error:", err);
        list.innerHTML = `<p class="empty-reviews-note" style="color:#9b2f25;">${escapeAccountHtml(err.message)}</p>`;
    }
}

window.startEditUserReview = function (id) {
    const review = userReviewsCache.find((r) => Number(r.id) === Number(id));
    if (!review) return;

    editingReviewId = review.id;
    selectedRating = Math.max(1, Math.min(5, Number(review.rating) || 5));
    updateStars(selectedRating);

    const commentEl = document.getElementById("reviewComment");
    const titleEl = document.getElementById("reviewFormTitle");
    const submitBtn = document.getElementById("submitReviewBtn");
    const cancelBtn = document.getElementById("cancelEditReviewBtn");
    const msgEl = document.getElementById("reviewMsg");

    if (commentEl) {
        commentEl.value = review.comment || "";
        commentEl.focus();
    }
    if (titleEl) titleEl.textContent = "تعديل تقييمك";
    if (submitBtn) submitBtn.textContent = "حفظ التعديل";
    if (cancelBtn) cancelBtn.classList.remove("hidden");
    if (msgEl) msgEl.textContent = "";
};

function resetReviewForm() {
    editingReviewId = null;
    selectedRating = 5;
    updateStars(selectedRating);

    const commentEl = document.getElementById("reviewComment");
    const titleEl = document.getElementById("reviewFormTitle");
    const submitBtn = document.getElementById("submitReviewBtn");
    const cancelBtn = document.getElementById("cancelEditReviewBtn");

    if (commentEl) commentEl.value = "";
    if (titleEl) titleEl.textContent = "تقييم المتجر";
    if (submitBtn) submitBtn.textContent = "إرسال التقييم";
    if (cancelBtn) cancelBtn.classList.add("hidden");
}

const cancelEditReviewBtn = document.getElementById("cancelEditReviewBtn");
if (cancelEditReviewBtn) {
    cancelEditReviewBtn.addEventListener("click", () => {
        resetReviewForm();
        const msgEl = document.getElementById("reviewMsg");
        if (msgEl) msgEl.textContent = "";
    });
}

const submitReviewBtn = document.getElementById("submitReviewBtn") || document.querySelector(".user-submit-btn");
if (submitReviewBtn) {
    submitReviewBtn.addEventListener("click", async () => {
        const commentEl = document.getElementById("reviewComment") || document.querySelector(".profile-note");
        const msgEl = document.getElementById("reviewMsg");
        const comment = commentEl ? commentEl.value.trim() : "";

        if (!comment) {
            setMsg(msgEl, "يرجى كتابة رأيك قبل إرسال التقييم.", true);
            return;
        }

        const isEditing = editingReviewId !== null;
        const payload = isEditing
            ? { action: "update", id: editingReviewId, rating: selectedRating, comment }
            : {
                action: "create",
                customer_name: currentUser ? currentUser.name : "",
                product_name: "تقييم عام للمتجر",
                rating: selectedRating,
                comment,
            };

        try {
            const res = await fetch(`${ACCOUNT_API}/reviews.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "فشل حفظ التقييم");
            }
            setMsg(msgEl, json.message || "تم حفظ التقييم بنجاح.", false);
            resetReviewForm();
            await loadCurrentUserReviews();
        } catch (err) {
            setMsg(msgEl, err.message, true);
        }
    });
}

/* ============================================================
   4. سلة المشتريات داخل صفحة العميل (منع تخطي المتاح + معالجة التزامن)
   ============================================================ */
let profileCart = [];

function readProfileCart() {
    try {
        const raw = localStorage.getItem("vickey_cart");
        const parsed = raw ? JSON.parse(raw) : [];
        profileCart = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        profileCart = [];
    }
}

function saveProfileCart() {
    try {
        localStorage.setItem("vickey_cart", JSON.stringify(profileCart));
    } catch (_) {}
}

function getProfileItemMaxStock(item) {
    if (item && item.max_stock !== null && item.max_stock !== undefined && !Number.isNaN(Number(item.max_stock))) {
        return Math.max(0, Number(item.max_stock));
    }
    return Infinity;
}

function getProfileProductQty(productId) {
    if (!productId) return 0;
    return profileCart.reduce((sum, c) => {
        return Number(c.product_id) === Number(productId) ? sum + (Number(c.quantity) || 1) : sum;
    }, 0);
}

function applyProfileStockConflicts(conflicts) {
    if (!Array.isArray(conflicts) || !conflicts.length) return;
    const availMap = {};
    conflicts.forEach((c) => {
        availMap[Number(c.product_id)] = Math.max(0, Number(c.available) || 0);
    });

    const remainingMap = { ...availMap };
    const nextCart = [];
    for (const item of profileCart) {
        const pid = item.product_id ? Number(item.product_id) : null;
        if (pid !== null && Object.prototype.hasOwnProperty.call(remainingMap, pid)) {
            item.max_stock = availMap[pid];
            const allowed = Math.min(Number(item.quantity) || 1, remainingMap[pid]);
            if (allowed <= 0) continue;
            item.quantity = allowed;
            remainingMap[pid] -= allowed;
        }
        nextCart.push(item);
    }

    profileCart = nextCart;
    saveProfileCart();
    renderProfileCart();
}

function prefillProfileCheckout() {
    if (!currentUser) return;
    const n = document.getElementById("pCustName");
    const p = document.getElementById("pCustPhone");
    const a = document.getElementById("pCustAddress");
    if (n && !n.value) n.value = currentUser.name || "";
    if (p && !p.value) p.value = currentUser.phone || "";
    if (a && !a.value) a.value = currentUser.address || "";
}

function formatAccountPrice(num) {
    const rounded = Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;
    return rounded.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function renderProfileCart() {
    const badge = document.getElementById("profileCartCount");
    const itemsBox = document.getElementById("profileCartItems");
    const totalEl = document.getElementById("profileCartTotal");
    const form = document.getElementById("profileCheckoutForm");

    const totalQty = profileCart.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
    if (badge) {
        if (totalQty > 0) {
            badge.textContent = totalQty;
            badge.hidden = false;
        } else {
            badge.textContent = "";
            badge.hidden = true;
        }
    }

    if (!itemsBox || !totalEl) return;

    if (!profileCart.length) {
        itemsBox.innerHTML = `<p style="text-align:center;opacity:.7;padding:24px 0;">السلة فارغة حالياً.</p>`;
        totalEl.textContent = "0";
        if (form) form.hidden = true;
        return;
    }

    let total = 0;
    itemsBox.innerHTML = profileCart.map((item, idx) => {
        const qty = Number(item.quantity) || 1;
        const price = Number(item.price) || 0;
        const line = Math.round(price * qty * 100) / 100;
        total = Math.round((total + line) * 100) / 100;

        const maxStock = getProfileItemMaxStock(item);
        const totalPidQty = item.product_id ? getProfileProductQty(item.product_id) : qty;
        const atLimit = Number.isFinite(maxStock) && totalPidQty >= maxStock;

        return `
            <div class="p-cart-item">
                <img src="${escapeAccountHtml(item.image || "images/cheese3.jpeg")}" alt="${escapeAccountHtml(item.name)}">
                <div class="p-cart-meta">
                    <h6>${escapeAccountHtml(item.name)}</h6>
                    <p>${formatAccountPrice(price)} جنيه × ${qty} = <strong>${formatAccountPrice(line)} جنيه</strong></p>
                    <div class="p-cart-controls">
                        <button type="button" class="p-qty-btn p-dec" data-idx="${idx}">-</button>
                        <strong>${qty}</strong>
                        <button type="button" class="p-qty-btn p-inc" data-idx="${idx}" ${atLimit ? "disabled title='وصلت للكمية المتاحة'" : ""}>+</button>
                        <button type="button" class="p-remove-btn" data-idx="${idx}">حذف</button>
                    </div>
                    ${atLimit ? `<span class="cart-limit-note">الكمية المتاحة: ${maxStock}</span>` : ""}
                </div>
            </div>
        `;
    }).join("");

    totalEl.textContent = formatAccountPrice(total);
    if (form) form.hidden = false;
}

function openProfileCartDrawer() {
    const drawer = document.getElementById("profileCartDrawer");
    if (!drawer) return;
    readProfileCart();
    renderProfileCart();
    prefillProfileCheckout();
    drawer.hidden = false;
}

function closeProfileCartDrawer() {
    const drawer = document.getElementById("profileCartDrawer");
    if (!drawer) return;
    drawer.hidden = true;
}

function initProfileCart() {
    const cartBtn = document.getElementById("profileCartBtn");
    const drawer = document.getElementById("profileCartDrawer");
    const closeBtn = document.getElementById("closeProfileCart");
    const itemsBox = document.getElementById("profileCartItems");
    const form = document.getElementById("profileCheckoutForm");

    if (!cartBtn || !drawer) return;

    readProfileCart();
    renderProfileCart();
    prefillProfileCheckout();

    cartBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (drawer.hidden) {
            openProfileCartDrawer();
        } else {
            closeProfileCartDrawer();
        }
    });

    // منع أي تفاعل داخل درج السلة (زيادة/نقصان/حذف/كتابة) من الصعود لـ document وإغلاق السلة
    drawer.addEventListener("click", (e) => {
        e.stopPropagation();
    });

    if (closeBtn) {
        closeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            closeProfileCartDrawer();
        });
    }

    document.addEventListener("click", (e) => {
        if (!drawer.hidden && !drawer.contains(e.target) && !cartBtn.contains(e.target)) {
            closeProfileCartDrawer();
        }
    });

    if (itemsBox) {
        itemsBox.addEventListener("click", (e) => {
            const idx = Number(e.target.dataset.idx);
            if (Number.isNaN(idx) || !profileCart[idx]) return;
            if (e.target.classList.contains("p-remove-btn")) {
                profileCart.splice(idx, 1);
            } else if (e.target.classList.contains("p-inc")) {
                const item = profileCart[idx];
                const maxStock = getProfileItemMaxStock(item);
                const currentQty = item.product_id ? getProfileProductQty(item.product_id) : (Number(item.quantity) || 1);
                if (currentQty >= maxStock) return;
                item.quantity = (Number(item.quantity) || 1) + 1;
            } else if (e.target.classList.contains("p-dec")) {
                if ((Number(profileCart[idx].quantity) || 1) > 1) {
                    profileCart[idx].quantity -= 1;
                } else {
                    profileCart.splice(idx, 1);
                }
            } else {
                return;
            }
            saveProfileCart();
            renderProfileCart();
        });
    }

    if (form) {
        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const msgEl = document.getElementById("profileCheckoutMsg");
            const submitBtn = form.querySelector('button[type="submit"]');
            if (!profileCart.length) return;

            const payload = {
                action: "create",
                customer_name: document.getElementById("pCustName").value.trim(),
                customer_phone: document.getElementById("pCustPhone").value.trim(),
                customer_address: document.getElementById("pCustAddress").value.trim(),
                notes: document.getElementById("pCustNotes").value.trim(),
                items: profileCart,
            };

            if (submitBtn) submitBtn.disabled = true;

            try {
                const res = await fetch(`${ACCOUNT_API}/orders.php`, {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                const json = await res.json();

                if (res.status === 409 || json.stock_conflict) {
                    if (json.stock_conflicts) {
                        applyProfileStockConflicts(json.stock_conflicts);
                    }
                    setMsg(msgEl, json.message, true);
                    return;
                }

                if (!res.ok || !json.success) throw new Error(json.message || "فشل إرسال الطلب");

                if (json.saved_user && currentUser) {
                    currentUser.phone = json.saved_user.phone;
                    currentUser.address = json.saved_user.address;
                }
                setMsg(msgEl, json.message, false);
                profileCart = [];
                saveProfileCart();
                renderProfileCart();
                form.reset();
                prefillProfileCheckout();
                await loadCurrentUserOrders();
            } catch (err) {
                setMsg(msgEl, err.message, true);
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }
}

/* ============================================================
   5. عرض بيانات العميل + تعديل البيانات والعنوان + الجلسة والخروج
   ============================================================ */
function renderUserProfileHeader(user) {
    if (!user) return;
    const avatarEl = document.getElementById("profileAvatar");
    const nameEl = document.getElementById("profileName") || document.querySelector(".profile-name");
    const emailEl = document.getElementById("profileEmail") || document.querySelector(".profile-email");
    const metaEl = document.getElementById("profileMeta");

    const firstChar = (user.name || "ع").trim().charAt(0).toUpperCase();
    if (avatarEl) avatarEl.textContent = firstChar;
    if (nameEl) nameEl.textContent = user.name || "";
    if (emailEl) emailEl.textContent = user.email || "";

    if (metaEl) {
        const parts = [];
        if (user.phone && user.phone.trim()) {
            parts.push(`<i class="fa-solid fa-phone" style="margin-left:6px;font-size:12px;"></i>${escapeAccountHtml(user.phone.trim())}`);
        }
        if (user.address && user.address.trim()) {
            parts.push(`<i class="fa-solid fa-location-dot" style="margin-left:6px;font-size:12px;"></i>${escapeAccountHtml(user.address.trim())}`);
        }
        metaEl.innerHTML = parts.length
            ? parts.join(' <span style="margin:0 8px;opacity:.5;">•</span> ')
            : "لم يتم إضافة رقم الهاتف أو عنوان التوصيل بعد";
    }
}

function initEditProfileModal() {
    const openBtn = document.getElementById("openEditProfileBtn");
    const modal = document.getElementById("editProfileModal");
    const closeBtn = document.getElementById("closeEditProfileModal");
    const cancelBtn = document.getElementById("cancelEditProfileBtn");
    const form = document.getElementById("editProfileForm");
    const msgEl = document.getElementById("editProfileMsg");

    if (!openBtn || !modal || !form) return;

    const closeModal = () => { modal.hidden = true; };

    openBtn.addEventListener("click", () => {
        if (!currentUser) return;
        document.getElementById("epName").value = currentUser.name || "";
        document.getElementById("epPhone").value = currentUser.phone || "";
        document.getElementById("epAddress").value = currentUser.address || "";
        if (msgEl) msgEl.textContent = "";
        modal.hidden = false;
    });

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("epName").value.trim();
        const phone = document.getElementById("epPhone").value.trim();
        const address = document.getElementById("epAddress").value.trim();

        if (!name) {
            setMsg(msgEl, "يرجى إدخال الاسم بالكامل.", true);
            return;
        }

        try {
            const res = await fetch(`${ACCOUNT_API}/auth.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "update_profile", name, phone, address }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "فشل حفظ البيانات");
            }

            currentUser = json.user || { ...currentUser, name, phone, address };
            renderUserProfileHeader(currentUser);

            // تحديث حقول الطلب في السلة فوراً بالبيانات الجديدة
            const n = document.getElementById("pCustName");
            const p = document.getElementById("pCustPhone");
            const a = document.getElementById("pCustAddress");
            if (n) n.value = currentUser.name || "";
            if (p) p.value = currentUser.phone || "";
            if (a) a.value = currentUser.address || "";

            setMsg(msgEl, json.message || "تم حفظ البيانات بنجاح.", false);
            setTimeout(closeModal, 700);
        } catch (err) {
            setMsg(msgEl, err.message, true);
        }
    });
}

const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        try {
            await fetch(`${ACCOUNT_API}/auth.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "logout" }),
            });
        } catch (_) {}
        window.location.replace("account.html");
    });
}

async function initAccountSession() {
    const isAuthPage = Boolean(loginForm || registerForm);
    const isProfilePage = Boolean(document.getElementById("reviewsSection"));
    if (!isAuthPage && !isProfilePage) return;

    try {
        const res = await fetch(`${ACCOUNT_API}/auth.php?action=me`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        const json = await res.json();
        const user = json.success && json.authenticated ? json.user : null;

        if (isAuthPage && user) {
            window.location.replace("login.html");
            return;
        }

        if (isProfilePage) {
            if (!user) {
                window.location.replace("account.html");
                return;
            }
            currentUser = user;
            renderUserProfileHeader(user);
            prefillProfileCheckout();
            await loadCurrentUserOrders();
            await loadCurrentUserReviews();
        }
    } catch (err) {
        console.error("Session check error:", err);
        if (isProfilePage) {
            window.location.replace("account.html");
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    initProfileCart();
    initEditProfileModal();
    initAccountSession();
});

window.addEventListener("pageshow", (event) => {
    readProfileCart();
    renderProfileCart();
    if (event.persisted) {
        initAccountSession();
    }
});

window.addEventListener("storage", (event) => {
    if (event.key === "vickey_cart") {
        readProfileCart();
        renderProfileCart();
    }
});


/* ============================================================
   6. الدردشة المباشرة + عداد الرسائل غير المقروءة للعميل (login.html)
   ============================================================ */
(function initCustomerProfileChat() {
    const toggleBtn = document.getElementById("chatToggleBtn");
    const widget = document.getElementById("chatWidget");
    const closeBtn = document.getElementById("chatCloseBtn");
    const messagesBox = document.getElementById("chatMessages");
    const quickOptions = document.getElementById("chatQuickOptions");
    const form = document.getElementById("chatForm");
    const input = document.getElementById("chatInput");
    const unreadBadge = document.getElementById("chatUnreadBadge");

    if (!toggleBtn || !widget || !messagesBox || !form) return;

    let lastSig = "";

    function formatTime(ts) {
        if (!ts) return "";
        return (String(ts).split(" ")[1] || "").slice(0, 5);
    }

    function updateBadge(count) {
        if (!unreadBadge) return;
        const n = Number(count) || 0;
        if (n > 0 && !widget.classList.contains("open")) {
            unreadBadge.textContent = n > 99 ? "99+" : String(n);
            unreadBadge.hidden = false;
        } else {
            unreadBadge.textContent = "";
            unreadBadge.hidden = true;
        }
    }

    function renderChat(messages) {
        const welcome = `
            <div class="chat-msg bot-msg">
                أهلاً بك! اختر من الخيارات بالأسفل أو اكتب رسالتك وسيرد عليك مدير المتجر مباشرة.
            </div>
        `;
        if (!messages.length) {
            if (lastSig !== "empty") {
                messagesBox.innerHTML = welcome;
                lastSig = "empty";
            }
            return;
        }

        const sig = messages.map((m) => `${m.id}:${m.sender}`).join("|");
        if (sig === lastSig) return;
        lastSig = sig;

        messagesBox.innerHTML = welcome + messages.map((m) => `
            <div class="chat-msg ${m.sender === "customer" ? "user-msg" : "bot-msg"}">
                <div>${escapeAccountHtml(m.message)}</div>
                <span class="chat-msg-time">${formatTime(m.created_at)}</span>
            </div>
        `).join("");

        messagesBox.scrollTop = messagesBox.scrollHeight;
    }

    async function fetchChat(markRead = false) {
        try {
            const url = `${ACCOUNT_API}/chat.php?role=customer${markRead ? "&mark_read=1" : ""}`;
            const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
            if (!res.ok) return;
            const json = await res.json();
            if (!json.success) return;
            renderChat(json.messages || []);
            updateBadge(markRead ? 0 : json.unread_customer);
        } catch (err) {
            console.error("Profile chat fetch error:", err);
        }
    }

    async function sendCustomerMessage(text) {
        const clean = String(text || "").trim();
        if (!clean) return;
        const sendBtn = form.querySelector('button[type="submit"]');
        if (sendBtn) sendBtn.disabled = true;

        try {
            const res = await fetch(`${ACCOUNT_API}/chat.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "customer_send", message: clean }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.message || "تعذر إرسال الرسالة");
            if (input) input.value = "";
            await fetchChat(true);
        } catch (err) {
            alert(err.message);
        } finally {
            if (sendBtn) sendBtn.disabled = false;
        }
    }

    toggleBtn.addEventListener("click", () => {
        const isOpen = widget.classList.toggle("open");
        if (isOpen) {
            updateBadge(0);
            fetchChat(true);
            if (input) input.focus();
        }
    });

    if (closeBtn) {
        closeBtn.addEventListener("click", () => {
            widget.classList.remove("open");
        });
    }

    if (quickOptions) {
        quickOptions.addEventListener("click", (e) => {
            const btn = e.target.closest(".chat-quick-btn");
            if (!btn) return;
            sendCustomerMessage(btn.dataset.text || btn.textContent);
        });
    }

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        sendCustomerMessage(input ? input.value : "");
    });

    // تشغيل فوري + فحص مستمر سواء كان الشات مفتوحاً (يقرأ) أو مغلقاً (يظهر الرقم الأحمر)
    fetchChat(false);
    setInterval(() => {
        if (document.hidden) return;
        const isOpen = widget.classList.contains("open");
        fetchChat(isOpen);
    }, 4000);
})();