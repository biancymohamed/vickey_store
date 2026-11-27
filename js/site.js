/**
 * Vickey Store - Storefront JavaScript (Connected to PHP + MySQL APIs)
 */

const API_BASE = "api";

let products = [];
let offers = [];
let cart = [];
let loggedInUser = null;

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/* ============================================================
   1. بيانات المتجر (الشعار، الاسم، بيانات التواصل)
   ============================================================ */
async function loadStoreBranding() {
    try {
        const res = await fetch(`${API_BASE}/store.php`, { cache: "no-store" });
        const json = await res.json();
        if (!json.success || !json.data) return;

        const s = json.data;
        const navName = document.getElementById("navStoreName");
        const footerName = document.getElementById("footerStoreName");
        const footerDesc = document.getElementById("footerDescription");
        const footerPhone = document.getElementById("footerPhone");
        const footerWhatsapp = document.getElementById("footerWhatsapp");
        const footerEmail = document.getElementById("footerEmail");
        const footerAddress = document.getElementById("footerAddress");
        const footerHours = document.getElementById("footerHours");

        if (navName && s.store_name) {
            navName.innerHTML = s.logo_path
                ? `<img src="${escapeHtml(s.logo_path)}" alt="${escapeHtml(s.store_name)}" style="height:34px;vertical-align:middle;border-radius:6px;margin-inline-end:8px;">${escapeHtml(s.store_name)}`
                : escapeHtml(s.store_name);
        }
        if (footerName && s.store_name) footerName.textContent = s.store_name;
        if (footerDesc && s.description) footerDesc.textContent = s.description;
        if (footerPhone && s.phone) footerPhone.textContent = s.phone;
        if (footerWhatsapp && s.whatsapp) footerWhatsapp.textContent = s.whatsapp;
        if (footerEmail && s.email) footerEmail.textContent = s.email;
        if (footerAddress && s.address) footerAddress.textContent = s.address;
        if (footerHours && s.working_hours) footerHours.textContent = s.working_hours;
    } catch (err) {
        console.error("Store settings load error:", err);
    }
}

/* ============================================================
   2. المنتجات + البحث الفوري بدون إعادة بناء القسم أثناء الكتابة
   ============================================================ */
const bestSellingProducts = document.getElementById("bestSellingProducts");
const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");

let searchDropdown = null;
let searchTimer = null;
let isGridFiltered = false;

function normalizeSearchText(text) {
    return String(text ?? "")
        .toLowerCase()
        .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/\s+/g, " ")
        .trim();
}

const SEARCH_ALIASES = {
    cheddar: "شيدر",
    mozzarella: "موتزاريلا",
    roumy: "رومي",
    romi: "رومي",
    white: "بيضاء",
    cheese: "جبن",
    butter: "زبده",
    dairy: "البان",
    milk: "حليب",
};

function expandQueryTokens(rawQuery) {
    const normalized = normalizeSearchText(rawQuery);
    if (!normalized) return [];
    return normalized.split(" ").map((token) => {
        const alias = SEARCH_ALIASES[token];
        return alias ? [token, normalizeSearchText(alias)] : [token];
    });
}

function buildSearchableText(item) {
    return normalizeSearchText(
        `${item.name || ""} ${item.product_name || ""} ${item.category || ""} ${item.description || ""} ${item.price || ""}`
    );
}

function matchesSmartQuery(item, tokenGroups) {
    if (!tokenGroups.length) return true;
    const haystack = buildSearchableText(item);
    return tokenGroups.every((group) => group.some((word) => haystack.includes(word)));
}

function getSearchMatches(rawValue) {
    const tokenGroups = expandQueryTokens(rawValue);
    if (!tokenGroups.length) {
        return { matchedProducts: products, matchedOffers: [] };
    }

    const normRaw = normalizeSearchText(rawValue);
    const matchedProducts = products
        .filter((p) => matchesSmartQuery(p, tokenGroups))
        .sort((a, b) => {
            const aStarts = normalizeSearchText(a.name).startsWith(normRaw) ? 1 : 0;
            const bStarts = normalizeSearchText(b.name).startsWith(normRaw) ? 1 : 0;
            return bStarts - aStarts;
        });

    const matchedOffers = offers
        .map((offer, idx) => ({ offer, idx }))
        .filter(({ offer }) => matchesSmartQuery(offer, tokenGroups));

    return { matchedProducts, matchedOffers };
}

function setupSearchDropdown() {
    if (!searchInput || searchDropdown) return;
    const searchBox = searchInput.closest(".search");
    if (!searchBox || !searchBox.parentNode) return;

    const wrap = document.createElement("div");
    wrap.className = "search-wrap";
    searchBox.parentNode.insertBefore(wrap, searchBox);
    wrap.appendChild(searchBox);

    searchDropdown = document.createElement("div");
    searchDropdown.id = "searchDropdown";
    searchDropdown.className = "search-dropdown";
    searchDropdown.hidden = true;
    wrap.appendChild(searchDropdown);

    document.addEventListener("click", (e) => {
        if (!wrap.contains(e.target)) {
            searchDropdown.hidden = true;
        }
    });

    searchDropdown.addEventListener("click", (e) => {
        const addBtn = e.target.closest(".search-quick-add");
        if (addBtn) {
            const type = addBtn.dataset.type;
            let added = false;
            if (type === "product") {
                const p = products.find((item) => Number(item.id) === Number(addBtn.dataset.id));
                if (p) {
                    added = addToCart({
                        product_id: p.id,
                        name: p.name,
                        price: Number(p.price),
                        image: p.image_path,
                        max_stock: Number(p.quantity),
                    });
                }
            } else if (type === "offer") {
                const o = offers[Number(addBtn.dataset.idx)];
                if (o) {
                    added = addToCart({
                        product_id: o.product_id,
                        name: `${o.product_name} (${o.name})`,
                        price: Number(o.new_price),
                        image: o.image_path,
                    });
                }
            }
            flashAddedFeedback(addBtn, added, "تم ✓");
            return;
        }

        const infoBox = e.target.closest(".search-result-info");
        if (infoBox) {
            searchDropdown.hidden = true;
            if (infoBox.dataset.type === "offer") {
                const targetEl = document.getElementById("offers");
                if (targetEl) targetEl.scrollIntoView({ behavior: "smooth" });
            } else {
                applyGridSearch();
            }
        }
    });
}

function renderSearchDropdown(matchedProducts, matchedOffers, rawQuery) {
    if (!searchDropdown) return;
    if (!rawQuery.trim()) {
        searchDropdown.hidden = true;
        return;
    }

    const offerRows = matchedOffers.slice(0, 3).map(({ offer, idx }) => `
        <div class="search-result-item">
            <img src="${escapeHtml(offer.image_path)}" alt="${escapeHtml(offer.product_name)}">
            <div class="search-result-info" data-type="offer">
                <strong>${escapeHtml(offer.name)} — ${escapeHtml(offer.product_name)}</strong>
                <span>${Number(offer.new_price).toLocaleString("en-US")} EGP <span class="search-offer-tag">خصم ${offer.discount_percent}%</span></span>
            </div>
            <button type="button" class="search-quick-add" data-type="offer" data-idx="${idx}">أضف</button>
        </div>
    `).join("");

    const productRows = matchedProducts.slice(0, 6).map((p) => {
        const outOfStock = Number(p.quantity) <= 0;
        return `
            <div class="search-result-item">
                <img src="${escapeHtml(p.image_path)}" alt="${escapeHtml(p.name)}">
                <div class="search-result-info" data-type="product">
                    <strong>${escapeHtml(p.name)}</strong>
                    <span>${Number(p.price).toLocaleString("en-US")} EGP</span>
                </div>
                <button type="button" class="search-quick-add" data-type="product" data-id="${p.id}" ${outOfStock ? "disabled" : ""}>
                    ${outOfStock ? "نفد" : "أضف"}
                </button>
            </div>
        `;
    }).join("");

    const content = offerRows + productRows;
    searchDropdown.innerHTML = content || `<p class="search-empty-msg">لا توجد نتائج مطابقة لـ "${escapeHtml(rawQuery)}"</p>`;
    searchDropdown.hidden = false;
}

async function loadProducts(category = "") {
    if (!bestSellingProducts) return;
    try {
        const url = category ? `${API_BASE}/products.php?category=${encodeURIComponent(category)}` : `${API_BASE}/products.php`;
        const res = await fetch(url, { cache: "no-store" });
        const json = await res.json();
        products = json.success ? (json.data || []) : [];
        isGridFiltered = false;
        displayProducts(products);
        syncCartStockFromProducts();
    } catch (err) {
        bestSellingProducts.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:#c0392b;">تعذر تحميل المنتجات من قاعدة البيانات. تأكد من تشغيل Apache و MySQL في XAMPP.</p>`;
    }
}

function displayProducts(productsToShow) {
    if (!bestSellingProducts) return;
    if (!productsToShow.length) {
        bestSellingProducts.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:#756556;padding:30px 0;">لا توجد منتجات مطابقة حالياً.</p>`;
        return;
    }

    bestSellingProducts.innerHTML = productsToShow.map((product) => {
        const outOfStock = Number(product.quantity) <= 0;
        return `
            <div>
                <img src="${escapeHtml(product.image_path)}" alt="${escapeHtml(product.name)}" loading="lazy">
                <h3>${escapeHtml(product.name)}</h3>
                <p>Price: ${Number(product.price).toLocaleString("en-US")} EGP</p>
                <button type="button" class="button addToCartBtn" data-id="${product.id}" ${outOfStock ? "disabled style='opacity:0.5;cursor:not-allowed;'" : ""}>
                    ${outOfStock ? "Out of Stock" : "Add to Cart"}
                </button>
            </div>
        `;
    }).join("");
}

// بحث فوري في القائمة المنسدلة فقط (بدون لمس Best Selling نهائياً)
function handleLiveSearch() {
    if (!searchInput) return;
    setupSearchDropdown();

    const rawValue = searchInput.value.trim();
    if (!rawValue) {
        renderSearchDropdown([], [], "");
        if (isGridFiltered) {
            isGridFiltered = false;
            displayProducts(products);
        }
        return;
    }

    const { matchedProducts, matchedOffers } = getSearchMatches(rawValue);
    renderSearchDropdown(matchedProducts, matchedOffers, rawValue);
}

// تصفية قسم Best Selling فقط عند الضغط على Enter أو زر البحث
function applyGridSearch() {
    if (!searchInput) return;
    const rawValue = searchInput.value.trim();

    if (searchDropdown) searchDropdown.hidden = true;

    if (!rawValue) {
        if (isGridFiltered) {
            isGridFiltered = false;
            displayProducts(products);
        }
        return;
    }

    const { matchedProducts } = getSearchMatches(rawValue);
    isGridFiltered = true;
    displayProducts(matchedProducts);

    const bestSec = document.getElementById("best");
    if (bestSec) bestSec.scrollIntoView({ behavior: "smooth" });
}

if (searchInput) {
    setupSearchDropdown();
    searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(handleLiveSearch, 100);
    });
    searchInput.addEventListener("focus", () => {
        if (searchInput.value.trim()) handleLiveSearch();
    });
    searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            applyGridSearch();
        } else if (e.key === "Escape" && searchDropdown) {
            searchDropdown.hidden = true;
        }
    });
}

if (searchBtn) {
    searchBtn.addEventListener("click", applyGridSearch);
}

document.querySelectorAll("[data-search-filter]").forEach((card) => {
    card.style.cursor = "pointer";
    card.addEventListener("click", () => {
        const keyword = card.dataset.searchFilter || "";
        if (searchInput) {
            searchInput.value = searchInput.value === keyword ? "" : keyword;
            applyGridSearch();
        }
    });
});

/* ============================================================
   3. العروض النشطة (من MySQL)
   ============================================================ */
const offersContainer = document.getElementById("offersContainer");

async function loadOffers() {
    if (!offersContainer) return;
    try {
        const res = await fetch(`${API_BASE}/offers.php?active=1`, { cache: "no-store" });
        const json = await res.json();
        offers = json.success ? (json.data || []) : [];

        if (!offers.length) {
            offersContainer.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:#756556;">لا توجد عروض نشطة حالياً.</p>`;
            return;
        }

        offersContainer.innerHTML = offers.map((offer, idx) => `
            <div>
                <span class="discount">${offer.discount_percent}% OFF</span>
                <img src="${escapeHtml(offer.image_path)}" alt="${escapeHtml(offer.product_name)}" loading="lazy">
                <h3>${escapeHtml(offer.name)}</h3>
                <p>${escapeHtml(offer.product_name)}</p>
                <p>
                    <span class="old-price">${Number(offer.old_price).toLocaleString("en-US")} EGP</span>
                    <span class="new-price">${Number(offer.new_price).toLocaleString("en-US")} EGP</span>
                </p>
                <button type="button" class="button shopNowBtn" data-index="${idx}">Add to Cart</button>
            </div>
        `).join("");
    } catch (err) {
        console.error("Offers load error:", err);
    }
}

/* ============================================================
   4. سلة المشتريات وإتمام الطلب (التحقق المحلي بدون طلبات + معالجة التزامن)
   ============================================================ */
const cartCount = document.getElementById("cartCount");
const cartIcon = document.getElementById("cartIcon");
const cartSection = document.getElementById("cartSection");
const closeCart = document.getElementById("closeCart");
const continueShopping = document.getElementById("continueShopping");
const cartItems = document.getElementById("cartItems");
const cartTotal = document.getElementById("cartTotal");
const checkoutForm = document.getElementById("checkoutForm");
const checkoutLoginPrompt = document.getElementById("checkoutLoginPrompt");

function saveCartToStorage() {
    try {
        localStorage.setItem("vickey_cart", JSON.stringify(cart));
    } catch (_) {}
}

function loadCartFromStorage() {
    try {
        const raw = localStorage.getItem("vickey_cart");
        if (raw) cart = JSON.parse(raw) || [];
    } catch (_) {
        cart = [];
    }
    updateCartCount();
    displayCart();
}

// معرفة الحد الأقصى المتاح محلياً من الذاكرة (بدون أي اتصال بالسيرفر)
function getProductMaxStock(productId, fallbackMax = null) {
    if (!productId) return Infinity;
    const liveProd = products.find((p) => Number(p.id) === Number(productId));
    if (liveProd) return Math.max(0, Number(liveProd.quantity) || 0);
    if (fallbackMax !== null && fallbackMax !== undefined && !Number.isNaN(Number(fallbackMax))) {
        return Math.max(0, Number(fallbackMax));
    }
    return Infinity;
}

// حساب إجمالي الكمية الموجودة في السلة لنفس المنتج (حتى لو أُضيف كمنتج وعرض معاً)
function getCartTotalQtyForProduct(productId) {
    if (!productId) return 0;
    return cart.reduce((sum, c) => {
        return Number(c.product_id) === Number(productId) ? sum + (Number(c.quantity) || 1) : sum;
    }, 0);
}

// مزامنة السلة مع الكميات الحقيقية عند تحميل الصفحة تلقائياً
function syncCartStockFromProducts() {
    if (!products.length || !cart.length) return;
    let changed = false;
    const remainingByPid = {};
    products.forEach((p) => {
        remainingByPid[Number(p.id)] = Math.max(0, Number(p.quantity) || 0);
    });

    const nextCart = [];
    for (const item of cart) {
        const pid = item.product_id ? Number(item.product_id) : null;
        if (pid !== null && Object.prototype.hasOwnProperty.call(remainingByPid, pid)) {
            const totalStock = Math.max(0, Number(products.find((p) => Number(p.id) === pid)?.quantity) || 0);
            if (item.max_stock !== totalStock) {
                item.max_stock = totalStock;
                changed = true;
            }
            const allowed = Math.min(Number(item.quantity) || 1, remainingByPid[pid]);
            if (allowed <= 0) {
                changed = true;
                continue;
            }
            if (allowed !== Number(item.quantity)) {
                item.quantity = allowed;
                changed = true;
            }
            remainingByPid[pid] -= allowed;
        }
        nextCart.push(item);
    }

    if (changed) {
        cart = nextCart;
        saveCartToStorage();
        updateCartCount();
        displayCart();
    }
}

// تعديل السلة تلقائياً إذا سبق عميل آخر بالشراء (استجابة 409 من السيرفر)
function applyStockConflictsToCart(conflicts) {
    if (!Array.isArray(conflicts) || !conflicts.length) return;
    const availMap = {};
    conflicts.forEach((c) => {
        availMap[Number(c.product_id)] = Math.max(0, Number(c.available) || 0);
    });

    const remainingMap = { ...availMap };
    const nextCart = [];
    for (const item of cart) {
        const pid = item.product_id ? Number(item.product_id) : null;
        if (pid !== null && Object.prototype.hasOwnProperty.call(remainingMap, pid)) {
            item.max_stock = availMap[pid];
            const allowed = Math.min(Number(item.quantity) || 1, remainingMap[pid]);
            if (allowed <= 0) {
                continue;
            }
            item.quantity = allowed;
            remainingMap[pid] -= allowed;
        }
        nextCart.push(item);
    }

    cart = nextCart;
    saveCartToStorage();
    updateCartCount();
    displayCart();
}

function addToCart(item) {
    const pid = item.product_id ? Number(item.product_id) : null;
    const maxStock = getProductMaxStock(pid, item.max_stock);
    const currentProductQty = getCartTotalQtyForProduct(pid);

    // منع تخطي الكمية المتاحة محلياً
    if (currentProductQty >= maxStock) {
        displayCart();
        return false;
    }

    const existing = cart.find((c) => c.product_id === item.product_id && c.name === item.name && c.price === item.price);
    if (existing) {
        existing.quantity = (Number(existing.quantity) || 1) + 1;
        if (Number.isFinite(maxStock)) existing.max_stock = maxStock;
    } else {
        cart.push({
            ...item,
            quantity: 1,
            max_stock: Number.isFinite(maxStock) ? maxStock : null,
        });
    }
    saveCartToStorage();
    updateCartCount();
    displayCart();
    return true;
}

function updateCartCount() {
    if (!cartCount) return;
    const totalQty = cart.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
    if (totalQty > 0) {
        cartCount.textContent = totalQty;
        cartCount.hidden = false;
    } else {
        cartCount.textContent = "";
        cartCount.hidden = true;
    }
}

function syncCheckoutVisibility() {
    const hasItems = cart.length > 0;
    if (checkoutForm) {
        checkoutForm.hidden = !hasItems || !loggedInUser;
    }
    if (checkoutLoginPrompt) {
        checkoutLoginPrompt.hidden = !hasItems || Boolean(loggedInUser);
    }
}

function formatPrice(num) {
    const rounded = Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;
    return rounded.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function displayCart() {
    if (!cartItems || !cartTotal) return;
    if (!cart.length) {
        cartItems.innerHTML = `<p style="text-align:center;color:#756556;">السلة فارغة حالياً.</p>`;
        cartTotal.textContent = "0";
        syncCheckoutVisibility();
        return;
    }

    let total = 0;
    cartItems.innerHTML = cart.map((item, index) => {
        const qty = Number(item.quantity) || 1;
        const price = Number(item.price) || 0;
        const lineTotal = Math.round(price * qty * 100) / 100;
        total = Math.round((total + lineTotal) * 100) / 100;

        const maxStock = getProductMaxStock(item.product_id, item.max_stock);
        const totalPidQty = getCartTotalQtyForProduct(item.product_id);
        const atLimit = Number.isFinite(maxStock) && totalPidQty >= maxStock;

        return `
            <div class="cart-product" style="display:flex;gap:12px;align-items:center;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #ece4d3;">
                <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" style="width:64px;height:52px;object-fit:cover;border-radius:8px;">
                <div style="flex:1;">
                    <h3 style="margin:0 0 4px;font-size:15px;">${escapeHtml(item.name)}</h3>
                    <p style="margin:0;font-size:14px;">${formatPrice(price)} EGP × ${qty} = <strong>${formatPrice(lineTotal)} EGP</strong></p>
                    <div class="cart-qty-row">
                        <button type="button" class="qty-btn qty-dec" data-index="${index}">-</button>
                        <strong>${qty}</strong>
                        <button type="button" class="qty-btn qty-inc" data-index="${index}" ${atLimit ? "disabled title='وصلت للكمية المتاحة'" : ""}>+</button>
                        <button type="button" class="remove-product" data-index="${index}"
                                style="background:#c0392b;color:#fff;border:0;padding:4px 10px;border-radius:6px;cursor:pointer;font-size:12px;margin-inline-start:auto;">
                            حذف
                        </button>
                    </div>
                    ${atLimit ? `<span class="cart-limit-note">الكمية المتاحة: ${maxStock}</span>` : ""}
                </div>
            </div>
        `;
    }).join("");

    cartTotal.textContent = formatPrice(total);
    syncCheckoutVisibility();
}

function flashAddedFeedback(btn, added, addedText = "تمت الإضافة ✓") {
    if (!btn) return;
    if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
    btn.textContent = added ? addedText : "الكمية المتاحة مكتملة";
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => {
        btn.textContent = btn.dataset.origText;
    }, 1000);
}

if (bestSellingProducts) {
    bestSellingProducts.addEventListener("click", (event) => {
        if (event.target.classList.contains("addToCartBtn")) {
            const id = Number(event.target.dataset.id);
            const product = products.find((p) => p.id === id);
            if (!product) return;
            const added = addToCart({
                product_id: product.id,
                name: product.name,
                price: Number(product.price),
                image: product.image_path,
                max_stock: Number(product.quantity),
            });
            flashAddedFeedback(event.target, added);
        }
    });
}

if (offersContainer) {
    offersContainer.addEventListener("click", (event) => {
        if (event.target.classList.contains("shopNowBtn")) {
            const idx = Number(event.target.dataset.index);
            const offer = offers[idx];
            if (!offer) return;
            const added = addToCart({
                product_id: offer.product_id,
                name: `${offer.product_name} (${offer.name})`,
                price: Number(offer.new_price),
                image: offer.image_path,
            });
            flashAddedFeedback(event.target, added);
        }
    });
}

if (cartItems) {
    cartItems.addEventListener("click", (event) => {
        const idx = Number(event.target.dataset.index);
        if (Number.isNaN(idx) || !cart[idx]) return;

        if (event.target.classList.contains("remove-product")) {
            cart.splice(idx, 1);
        } else if (event.target.classList.contains("qty-inc")) {
            const item = cart[idx];
            const maxStock = getProductMaxStock(item.product_id, item.max_stock);
            const currentPidQty = getCartTotalQtyForProduct(item.product_id);
            if (currentPidQty >= maxStock) {
                return; // لا يتخطى المتاح ولا يتصل بالسيرفر
            }
            item.quantity = (Number(item.quantity) || 1) + 1;
        } else if (event.target.classList.contains("qty-dec")) {
            if ((Number(cart[idx].quantity) || 1) > 1) {
                cart[idx].quantity -= 1;
            } else {
                cart.splice(idx, 1);
            }
        } else {
            return;
        }
        saveCartToStorage();
        updateCartCount();
        displayCart();
    });
}

if (cartIcon && cartSection) {
    cartIcon.addEventListener("click", (e) => {
        e.preventDefault();
        syncCheckoutVisibility();
        cartSection.hidden = false;
    });
}
if (closeCart && cartSection) {
    closeCart.addEventListener("click", () => { cartSection.hidden = true; });
}
if (continueShopping && cartSection) {
    continueShopping.addEventListener("click", () => { cartSection.hidden = true; });
}

if (checkoutForm) {
    checkoutForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fb = document.getElementById("checkoutFeedback");
        const submitBtn = checkoutForm.querySelector('button[type="submit"]');

        if (!loggedInUser) {
            window.location.href = "account.html";
            return;
        }
        if (!cart.length) {
            if (fb) { fb.textContent = "سلة المشتريات فارغة!"; fb.style.color = "#c0392b"; }
            return;
        }

        const payload = {
            action: "create",
            customer_name: document.getElementById("custName").value.trim(),
            customer_phone: document.getElementById("custPhone").value.trim(),
            customer_address: document.getElementById("custAddress").value.trim(),
            notes: document.getElementById("custNotes").value.trim(),
            items: cart,
        };

        if (submitBtn) submitBtn.disabled = true;

        try {
            const res = await fetch(`${API_BASE}/orders.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();

            if (res.status === 401 || json.auth_required) {
                window.location.href = "account.html";
                return;
            }

            // إذا تغير المخزون بسبب شراء عميل آخر في نفس اللحظة
            if (res.status === 409 || json.stock_conflict) {
                if (json.stock_conflicts) {
                    applyStockConflictsToCart(json.stock_conflicts);
                }
                if (fb) {
                    fb.textContent = json.message;
                    fb.style.color = "#c0392b";
                }
                loadProducts();
                return;
            }

            if (!res.ok || !json.success) throw new Error(json.message || "فشل إرسال الطلب");

            if (json.saved_user) {
                loggedInUser.phone = json.saved_user.phone;
                loggedInUser.address = json.saved_user.address;
            }

            if (fb) {
                fb.textContent = json.message;
                fb.style.color = "#2e7d32";
            }
            cart = [];
            saveCartToStorage();
            updateCartCount();
            displayCart();
            checkoutForm.reset();
            prefillCheckoutFromUser();
            loadProducts();
            alert(json.message);
        } catch (err) {
            if (fb) {
                fb.textContent = err.message;
                fb.style.color = "#c0392b";
            }
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

/* ============================================================
   5. تقييمات العملاء المعتمدة (approved=1 فقط)
   ============================================================ */
async function loadReviews() {
    const container = document.getElementById("reviewsContainer");
    if (!container) return;
    try {
        const res = await fetch(`${API_BASE}/reviews.php?approved=1`, { cache: "no-store" });
        const json = await res.json();
        const reviews = json.success ? (json.data || []) : [];

        if (!reviews.length) {
            container.innerHTML = `<p style="grid-column:1/-1;color:#f1e4c8;">كن أول من يقيّم منتجاتنا من حسابك!</p>`;
            return;
        }

        const main = reviews[0];
        const side1 = reviews[1] || null;
        const side2 = reviews[2] || null;

        container.innerHTML = `
            <div class="review-side">
                ${side1 ? `
                    <span>${"★".repeat(Number(side1.rating))}</span>
                    <p>"${escapeHtml(side1.comment)}"</p>
                    <h3>${escapeHtml(side1.customer_name)}</h3>
                ` : `<p>أجبان طبيعية طازجة يومياً</p><h3>Vickey Store</h3>`}
            </div>
            <div class="review-main">
                <div class="quote">“</div>
                <div class="stars">${"★".repeat(Number(main.rating))}</div>
                <h2>${escapeHtml(main.product_name)}</h2>
                <p>${escapeHtml(main.comment)}</p>
                <h3>${escapeHtml(main.customer_name)}</h3>
            </div>
            <div class="review-side">
                ${side2 ? `
                    <span>${"★".repeat(Number(side2.rating))}</span>
                    <p>"${escapeHtml(side2.comment)}"</p>
                    <h3>${escapeHtml(side2.customer_name)}</h3>
                ` : `<p>توصيل مبرد وسريع لباب البيت</p><h3>خدمة العملاء</h3>`}
            </div>
        `;
    } catch (err) {
        console.error("Reviews load error:", err);
    }
}

/* ============================================================
   6. تواصل معنا والنشرة البريدية
   ============================================================ */
const contactForm = document.getElementById("contactForm");
if (contactForm) {
    contactForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fb = document.getElementById("contactFeedback");
        const subjectEl = document.getElementById("contactSubject");
        const phoneEl = document.getElementById("contactPhone");
        const rawMessage = document.getElementById("contactMessage").value.trim();
        const subject = subjectEl ? subjectEl.value.trim() : "";

        try {
            const res = await fetch(`${API_BASE}/contact.php`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "contact",
                    name: document.getElementById("contactName").value.trim(),
                    email: document.getElementById("contactEmail").value.trim(),
                    phone: phoneEl ? phoneEl.value.trim() : "",
                    message: subject ? `[${subject}] ${rawMessage}` : rawMessage,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.message);
            if (fb) { fb.textContent = json.message; fb.style.color = "#2e7d32"; }
            contactForm.reset();
        } catch (err) {
            if (fb) { fb.textContent = err.message; fb.style.color = "#c0392b"; }
        }
    });
}

const newsletterForm = document.getElementById("newsletterForm");
if (newsletterForm) {
    newsletterForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fb = document.getElementById("newsletterFeedback");
        try {
            const res = await fetch(`${API_BASE}/contact.php`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "newsletter",
                    email: document.getElementById("newsletterEmail").value.trim(),
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.message);
            if (fb) { fb.textContent = json.message; fb.style.color = "#f2b33d"; }
            newsletterForm.reset();
        } catch (err) {
            if (fb) { fb.textContent = err.message; fb.style.color = "#ff8a80"; }
        }
    });
}

/* ============================================================
   7. أيقونة حساب العميل (توجيه لـ account.html + قائمة المستخدم)
   ============================================================ */
const userMenuWrap = document.getElementById("userMenuWrap");
const userBtn = document.getElementById("userBtn");
const userDropdown = document.getElementById("userDropdown");
const dropdownUserName = document.getElementById("dropdownUserName");
const dropdownUserEmail = document.getElementById("dropdownUserEmail");
const navLogoutBtn = document.getElementById("navLogoutBtn");

function prefillCheckoutFromUser() {
    if (!loggedInUser) return;
    const nameEl = document.getElementById("custName");
    const phoneEl = document.getElementById("custPhone");
    const addrEl = document.getElementById("custAddress");
    if (nameEl && !nameEl.value) nameEl.value = loggedInUser.name || "";
    if (phoneEl && !phoneEl.value) phoneEl.value = loggedInUser.phone || "";
    if (addrEl && !addrEl.value) addrEl.value = loggedInUser.address || "";
    syncCheckoutVisibility();
}

function renderUserIconState() {
    if (!userBtn || !userMenuWrap) return;

    if (loggedInUser) {
        const firstChar = (loggedInUser.name || "U").trim().charAt(0).toUpperCase();
        userBtn.textContent = firstChar;
        userBtn.classList.add("is-logged-in");
        userBtn.title = loggedInUser.name || "حسابي";
        userMenuWrap.classList.add("is-authenticated");

        if (dropdownUserName) dropdownUserName.textContent = loggedInUser.name || "";
        if (dropdownUserEmail) dropdownUserEmail.textContent = loggedInUser.email || "";
        if (userDropdown) userDropdown.hidden = false;
    } else {
        userBtn.innerHTML = `<i class="fa-regular fa-user"></i>`;
        userBtn.classList.remove("is-logged-in");
        userBtn.title = "تسجيل الدخول";
        userMenuWrap.classList.remove("is-authenticated", "is-open");

        if (userDropdown) userDropdown.hidden = true;
    }
}

async function checkStoreSession() {
    try {
        const res = await fetch(`${API_BASE}/auth.php?action=me`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        const json = await res.json();
        loggedInUser = json.success && json.authenticated ? json.user : null;
    } catch (_) {
        loggedInUser = null;
    }

    renderUserIconState();
    prefillCheckoutFromUser();
}

if (userBtn) {
    userBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!loggedInUser) {
            window.location.href = "account.html";
            return;
        }
        // على الموبايل أو عند النقر: يفتح أو يغلق القائمة المنسدلة
        if (userMenuWrap) userMenuWrap.classList.toggle("is-open");
    });
}

document.addEventListener("click", (e) => {
    if (userMenuWrap && !userMenuWrap.contains(e.target)) {
        userMenuWrap.classList.remove("is-open");
    }
});

if (navLogoutBtn) {
    navLogoutBtn.addEventListener("click", async () => {
        try {
            await fetch(`${API_BASE}/auth.php`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "logout" }),
            });
        } catch (_) {}
        loggedInUser = null;
        renderUserIconState();
    });
}

document.addEventListener("DOMContentLoaded", () => {
    loadCartFromStorage();
    loadStoreBranding();
    loadProducts();
    loadOffers();
    loadReviews();
    checkStoreSession();
});

// تحديث حالة الأيقونة فوراً عند الرجوع للصفحة بزر Back في المتصفح
window.addEventListener("pageshow", () => {
    checkStoreSession();
});

