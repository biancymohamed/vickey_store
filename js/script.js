/**
 * Vickey Store - Admin Dashboard JavaScript (Connected to PHP + MySQL APIs)
 * Phase 1 + Phase 2 (Orders Modal & Reviews Management)
 */

const API_BASE = "api";

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatDate(dateStr) {
    if (!dateStr) return "-";
    const onlyDate = String(dateStr).split(" ")[0];
    const parts = onlyDate.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
}

function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    return bytes >= 1024 * 1024
        ? (bytes / (1024 * 1024)).toFixed(2) + " MB"
        : Math.round(bytes / 1024) + " KB";
}

function getOrderStatusClass(status) {
    switch (status) {
        case "تم التوصيل":
            return "status-delivered";
        case "قيد التجهيز":
            return "status-processing";
        case "ملغي":
            return "status-cancelled";
        default:
            return "status-pending";
    }
}

function showFeedback(elId, message, isError = false) {
    const cleanMessage = String(message || "")
        .split("|")[0]
        .replace(/\s*\([^)]*\)\s*/g, "")
        .replace("وحفظه في قاعدة البيانات ", "")
        .trim();

    let toast = document.getElementById("vickeyToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "vickeyToast";
        Object.assign(toast.style, {
            position: "fixed",
            top: "24px",
            left: "24px",
            zIndex: "99999",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "12px 20px",
            borderRadius: "10px",
            fontSize: "14px",
            fontWeight: "600",
            boxShadow: "0 10px 25px rgba(59, 35, 20, 0.18)",
            transition: "opacity 0.3s ease, transform 0.3s ease",
            opacity: "0",
            transform: "translateY(-10px)",
        });
        document.body.appendChild(toast);
    }

    toast.style.background = isError ? "#b71c1c" : "#3b2314";
    toast.style.color = isError ? "#ffffff" : "#f2b33d";
    toast.style.borderRight = isError ? "4px solid #ff8a80" : "4px solid #d5aa55";
    toast.textContent = `${isError ? "✕" : "✓"} ${cleanMessage}`;

    requestAnimationFrame(() => {
        toast.style.opacity = "1";
        toast.style.transform = "translateY(0)";
    });

    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(-10px)";
    }, 3500);
}

async function apiGet(endpoint) {
    const res = await fetch(`${API_BASE}/${endpoint}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok || !json.success) {
        throw new Error(json.message || "حدث خطأ أثناء تحميل البيانات");
    }
    return json;
}

async function apiPostJson(endpoint, payload) {
    const res = await fetch(`${API_BASE}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
        throw new Error(json.message || "فشل تنفيذ العملية");
    }
    return json;
}

async function apiPostForm(endpoint, formData) {
    const res = await fetch(`${API_BASE}/${endpoint}`, {
        method: "POST",
        body: formData,
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
        throw new Error(json.message || "فشل حفظ البيانات");
    }
    return json;
}

/* ============================================================
   1. الصفحة الرئيسية للوحة التحكم (Dashboard.html)
   ============================================================ */
async function loadDashboardOverview() {
    const statProducts = document.getElementById("statTotalProducts");
    if (!statProducts) return;

    try {
        const res = await apiGet("dashboard.php");
        const { stats, recent_orders, low_stock_products, sales_chart, activities } = res;

        statProducts.textContent = `${stats.total_products} منتجات`;
        const statOrders = document.getElementById("statTotalOrders");
        const statSales = document.getElementById("statTotalSales");
        const statAvailable = document.getElementById("statAvailableProducts");
        const statOffers = document.getElementById("statActiveOffers");

        if (statOrders) statOrders.textContent = `${stats.total_orders} طلبات`;
        if (statSales) statSales.textContent = `${Number(stats.total_sales).toLocaleString("en-US")} جنيه`;
        if (statAvailable) statAvailable.textContent = `${stats.available_products} منتجات`;
        if (statOffers) statOffers.textContent = stats.active_offers;

        const recentOrdersBody = document.getElementById("recentOrdersBody");
        if (recentOrdersBody) {
            recentOrdersBody.innerHTML = recent_orders.length
                ? recent_orders.map((o) => `
                    <tr>
                        <td>#${escapeHtml(o.order_code)}</td>
                        <td>${escapeHtml(o.customer_name)}</td>
                        <td>${escapeHtml(o.items_summary || "-")}</td>
                        <td>${Number(o.total_amount).toLocaleString("en-US")} جنيه</td>
                        <td><span class="order-status ${getOrderStatusClass(o.status)}">${escapeHtml(o.status)}</span></td>
                    </tr>
                `).join("")
                : `<tr><td colspan="5">لا توجد طلبات حتى الآن</td></tr>`;
        }

        const dashStockBody = document.getElementById("dashboardStockBody");
        if (dashStockBody) {
            dashStockBody.innerHTML = low_stock_products.length
                ? low_stock_products.map((p) => `
                    <tr>
                        <td>${escapeHtml(p.name)}</td>
                        <td>${escapeHtml(p.category)}</td>
                        <td>${p.price} EGP</td>
                        <td>${p.quantity}</td>
                        <td>${escapeHtml(p.status)}</td>
                    </tr>
                `).join("")
                : `<tr><td colspan="5">لا توجد منتجات مسجلة</td></tr>`;
        }

        const chartContainer = document.getElementById("salesChartContainer");
        if (chartContainer) {
            renderSalesChart(chartContainer, sales_chart || []);
        }

        const activityList = document.getElementById("recentActivityList");
        if (activityList) {
            activityList.innerHTML = activities.length
                ? activities.map((a) => `
                    <div class="activity-item">
                        <h3>${escapeHtml(a.title)}</h3>
                        <p>${escapeHtml(a.details)}</p>
                        <span>${formatDate(a.created_at)}</span>
                    </div>
                `).join("")
                : `<p style="color:#7d6e60;">لا توجد أنشطة حديثة.</p>`;
        }
    } catch (err) {
        console.error(err);
    }
}

function renderSalesChart(container, rawData, mode = "area") {
    const data = [...rawData]
        .map((d) => ({
            sale_date: d.sale_date,
            revenue: Number(d.revenue) || 0,
        }))
        .sort((a, b) => String(a.sale_date).localeCompare(String(b.sale_date)));

    if (!data.length) {
        container.innerHTML = `
            <div class="sc-empty">
                <p>لا توجد بيانات مبيعات للعرض حالياً.</p>
            </div>
        `;
        return;
    }

    const totalRev = data.reduce((sum, d) => sum + d.revenue, 0);
    const avgRev = Math.round(totalRev / data.length);
    const peakItem = data.reduce((best, d) => (d.revenue > best.revenue ? d : best), data[0]);

    container.innerHTML = `
        <div class="sc-head">
            <div class="sc-metrics">
                <div class="sc-metric-pill" id="scMainPill">
                    <span id="scMainLabel">إجمالي الفترة</span>
                    <strong id="scMainValue">${totalRev.toLocaleString("en-US")} جنيه</strong>
                </div>
                <div class="sc-metric-pill">
                    <span>أعلى يوم (${formatDate(peakItem.sale_date)})</span>
                    <strong>${peakItem.revenue.toLocaleString("en-US")} جنيه</strong>
                </div>
                <div class="sc-metric-pill" id="scAvgPill">
                    <span id="scAvgLabel">المتوسط اليومي</span>
                    <strong id="scAvgValue">${avgRev.toLocaleString("en-US")} جنيه</strong>
                </div>
            </div>

            <div class="sc-switch ${mode === "bars" ? "is-bars" : ""}" role="tablist" aria-label="نمط الرسم">
                <span class="sc-switch-thumb"></span>
                <button type="button" class="sc-switch-btn ${mode === "area" ? "active" : ""}" data-mode="area">منحنى</button>
                <button type="button" class="sc-switch-btn ${mode === "bars" ? "active" : ""}" data-mode="bars">أعمدة</button>
            </div>
        </div>

        <div class="sc-stage" id="scStage"></div>

        <div class="sc-footer">
            <span><span class="sc-legend-dot"></span>مرّر المؤشر على أي يوم لاستعراض تفاصيله ومقارنته بالمتوسط</span>
            <span>أعلى مبيعات: <strong>${peakItem.revenue.toLocaleString("en-US")} جنيه</strong> (${formatDate(peakItem.sale_date)})</span>
        </div>
    `;

    const stage = container.querySelector("#scStage");
    const mainPill = container.querySelector("#scMainPill");
    const mainLabel = container.querySelector("#scMainLabel");
    const mainValue = container.querySelector("#scMainValue");
    const avgPill = container.querySelector("#scAvgPill");
    const avgLabel = container.querySelector("#scAvgLabel");
    const avgValue = container.querySelector("#scAvgValue");

    const containerW = Math.max(320, Math.round(stage.clientWidth || 720));
    const H = 225;
    const padL = 54;
    const padR = 30;
    const padT = 22;
    const padB = 34;

    // الحد الأدنى للمسافة بين كل يوم وآخر لتفعيل الـ Scroll الأفقي تلقائياً عند زيادة الأيام
    const minStep = mode === "bars" ? 90 : 100;
    const minRequiredW = padL + padR + Math.max(data.length - 1, 1) * minStep + 72;
    const W = Math.max(containerW, minRequiredW);

    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    const rawMax = Math.max(...data.map((d) => d.revenue), 100);
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const niceMax = Math.ceil(rawMax / (mag / 2)) * (mag / 2);

    const sideInset = data.length <= 2 ? plotW * 0.22 : (data.length === 3 ? plotW * 0.12 : 36);
    const usableW = Math.max(60, plotW - sideInset * 2);

    const points = data.map((d, idx) => {
        const x = data.length === 1
            ? padL + plotW / 2
            : padL + sideInset + (idx * usableW) / (data.length - 1);
        const y = baseY - (niceMax > 0 ? (d.revenue / niceMax) * plotH : 0);
        return { ...d, x, y, idx };
    });

    const steps = 4;
    let gridSvg = "";
    for (let i = 0; i <= steps; i++) {
        const val = Math.round((niceMax / steps) * i);
        const y = baseY - (plotH / steps) * i;
        gridSvg += `
            <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"
                  stroke="${i === 0 ? "#e6dccb" : "#f2eadc"}" stroke-width="1"/>
            <text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end"
                  fill="#a29383" font-size="11" font-family="Arial, sans-serif">
                ${val.toLocaleString("en-US")}
            </text>
        `;
    }

    const avgY = baseY - (niceMax > 0 ? (avgRev / niceMax) * plotH : 0);
    const avgLineSvg = data.length > 1 ? `
        <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${W - padR}" y2="${avgY.toFixed(1)}"
              stroke="#d5aa55" stroke-opacity="0.55" stroke-dasharray="5 5" stroke-width="1.2"/>
        <rect x="${W - padR - 54}" y="${(avgY - 10).toFixed(1)}" width="54" height="19" rx="9.5"
              fill="#fcf6e8" stroke="#ead7b0" stroke-width="1"/>
        <text x="${W - padR - 27}" y="${(avgY + 3).toFixed(1)}" text-anchor="middle"
              fill="#9a722a" font-size="10.5" font-weight="700">المتوسط</text>
    ` : "";

    function buildCalmCurve(pts) {
        if (pts.length === 1) {
            return `M ${padL + 24} ${pts[0].y.toFixed(1)} L ${W - padR - 24} ${pts[0].y.toFixed(1)}`;
        }
        let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const c1x = p0.x + (p1.x - p0.x) * 0.45;
            const c2x = p1.x - (p1.x - p0.x) * 0.45;
            d += ` C ${c1x.toFixed(1)} ${p0.y.toFixed(1)}, ${c2x.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
        }
        return d;
    }

    const sliceW = data.length === 1 ? plotW : Math.min(minStep, Math.max(56, usableW / Math.max(data.length - 1, 1)));
    let bodySvg = "";

    if (mode === "area") {
        const linePath = buildCalmCurve(points);
        const startX = points.length === 1 ? padL + 24 : points[0].x;
        const endX = points.length === 1 ? W - padR - 24 : points[points.length - 1].x;
        const areaPath = `${linePath} L ${endX.toFixed(1)} ${baseY} L ${startX.toFixed(1)} ${baseY} Z`;

        const nodesSvg = points.map((p) => `
            <g class="sc-point-group" data-idx="${p.idx}">
                <line class="sc-crosshair" x1="${p.x.toFixed(1)}" y1="${padT}" x2="${p.x.toFixed(1)}" y2="${baseY}"
                      stroke="url(#scHairlineGrad)" stroke-width="1.5"/>
                <circle class="sc-dot-aura" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="15"
                        fill="rgba(213, 170, 85, 0.22)"/>
                <circle class="sc-dot-core" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"
                        fill="#ffffff" stroke="#c99332" stroke-width="2.8"/>
                <text class="sc-date-label" x="${p.x.toFixed(1)}" y="${baseY + 22}" text-anchor="middle"
                      fill="#8d7c6c" font-size="11.5" font-family="Arial, sans-serif">
                    ${formatDate(p.sale_date)}
                </text>
                <rect x="${(p.x - sliceW / 2).toFixed(1)}" y="${padT}" width="${sliceW.toFixed(1)}" height="${plotH + 28}"
                      fill="transparent" style="cursor:pointer;"/>
            </g>
        `).join("");

        bodySvg = `
            <path class="sc-area-path" d="${areaPath}" fill="url(#scCalmAreaGrad)"/>
            <path class="sc-line-path" d="${linePath}" fill="none"
                  stroke="url(#scCalmLineGrad)" stroke-width="3" stroke-linecap="round"
                  filter="url(#scGentleGlow)"/>
            ${nodesSvg}
        `;
    } else {
        const barW = Math.min(48, Math.max(28, sliceW * 0.48));
        bodySvg = points.map((p, i) => {
            const barH = Math.max(8, baseY - p.y);
            const bx = p.x - barW / 2;
            return `
                <g class="sc-bar-group" data-idx="${p.idx}">
                    <line class="sc-crosshair" x1="${p.x.toFixed(1)}" y1="${padT}" x2="${p.x.toFixed(1)}" y2="${baseY}"
                          stroke="url(#scHairlineGrad)" stroke-width="1.2"/>
                    <rect class="sc-bar-rect" x="${bx.toFixed(1)}" y="${p.y.toFixed(1)}"
                          width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="${Math.min(12, barW / 2)}"
                          fill="url(#scCalmBarGrad)" style="animation-delay:${Math.min(i * 55, 650)}ms;"/>
                    <text class="sc-date-label" x="${p.x.toFixed(1)}" y="${baseY + 22}" text-anchor="middle"
                          fill="#8d7c6c" font-size="11.5" font-family="Arial, sans-serif">
                        ${formatDate(p.sale_date)}
                    </text>
                    <rect x="${(p.x - sliceW / 2).toFixed(1)}" y="${padT}" width="${sliceW.toFixed(1)}" height="${plotH + 28}"
                          fill="transparent" style="cursor:pointer;"/>
                </g>
            `;
        }).join("");
    }

    stage.innerHTML = `
        <svg class="sc-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="width:${W}px;height:${H}px;">
            <defs>
                <linearGradient id="scCalmLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#b98229"/>
                    <stop offset="50%" stop-color="#e2b453"/>
                    <stop offset="100%" stop-color="#c48f31"/>
                </linearGradient>
                <linearGradient id="scCalmAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stop-color="#e5b85c" stop-opacity="0.28"/>
                    <stop offset="65%" stop-color="#e5b85c" stop-opacity="0.06"/>
                    <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="scCalmBarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stop-color="#ecc064"/>
                    <stop offset="100%" stop-color="#c79136"/>
                </linearGradient>
                <linearGradient id="scHairlineGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stop-color="#d5aa55" stop-opacity="0"/>
                    <stop offset="50%" stop-color="#c99332" stop-opacity="0.55"/>
                    <stop offset="100%" stop-color="#d5aa55" stop-opacity="0"/>
                </linearGradient>
                <filter id="scGentleGlow" x="-15%" y="-25%" width="130%" height="150%">
                    <feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#d5aa55" flood-opacity="0.32"/>
                </filter>
            </defs>
            ${gridSvg}
            ${avgLineSvg}
            ${bodySvg}
        </svg>
    `;

    // ضبط طول أنيميشن المنحنى تلقائياً مهما زاد عدد الأيام
    const linePathEl = stage.querySelector(".sc-line-path");
    if (linePathEl && typeof linePathEl.getTotalLength === "function") {
        const len = Math.ceil(linePathEl.getTotalLength()) + 10;
        linePathEl.style.strokeDasharray = `${len}`;
        linePathEl.style.strokeDashoffset = `${len}`;
    }

    // عند تفعيل الـ Scroll الأفقي، ابدأ تلقائياً من أحدث الأيام
    if (W > containerW) {
        stage.scrollLeft = stage.scrollWidth;
    }

    const svgEl = stage.querySelector(".sc-svg");
    const groups = stage.querySelectorAll("[data-idx]");

    function resetHero() {
        svgEl.classList.remove("has-focus");
        groups.forEach((g) => g.classList.remove("is-active"));
        mainPill.classList.remove("is-highlighted");
        avgPill.classList.remove("is-highlighted");
        mainLabel.textContent = "إجمالي الفترة";
        mainValue.textContent = `${totalRev.toLocaleString("en-US")} جنيه`;
        avgLabel.textContent = "المتوسط اليومي";
        avgValue.textContent = `${avgRev.toLocaleString("en-US")} جنيه`;
        avgValue.classList.remove("is-up", "is-down");
    }

    groups.forEach((g) => {
        g.addEventListener("mouseenter", () => {
            const p = points[Number(g.dataset.idx)];
            if (!p) return;
            svgEl.classList.add("has-focus");
            groups.forEach((item) => item.classList.toggle("is-active", item === g));

            const diffPct = avgRev > 0 ? Math.round(((p.revenue - avgRev) / avgRev) * 100) : 0;
            mainPill.classList.add("is-highlighted");
            avgPill.classList.add("is-highlighted");
            mainLabel.textContent = `مبيعات يوم ${formatDate(p.sale_date)}`;
            mainValue.textContent = `${p.revenue.toLocaleString("en-US")} جنيه`;

            avgLabel.textContent = "مقارنة بالمتوسط";
            avgValue.classList.remove("is-up", "is-down");
            if (diffPct > 0) {
                avgValue.textContent = `▲ أعلى بـ ${diffPct}%`;
                avgValue.classList.add("is-up");
            } else if (diffPct < 0) {
                avgValue.textContent = `▼ أقل بـ ${Math.abs(diffPct)}%`;
                avgValue.classList.add("is-down");
            } else {
                avgValue.textContent = "مطابق للمتوسط";
            }
        });
    });

    stage.addEventListener("mouseleave", resetHero);

    container.querySelectorAll(".sc-switch-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (btn.dataset.mode === mode) return;
            renderSalesChart(container, rawData, btn.dataset.mode);
        });
    });

    if (container._scResizeHandler) {
        window.removeEventListener("resize", container._scResizeHandler);
    }
    let resizeTimer = null;
    container._scResizeHandler = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => renderSalesChart(container, rawData, mode), 180);
    };
    window.addEventListener("resize", container._scResizeHandler);
}

/* ============================================================
   2. إدارة المنتجات والمخزون (products.html & inventory.html)
   ============================================================ */
let cachedProducts = [];

function getProductBadgeClass(quantity, minQty = 5) {
    if (quantity <= 0) return "status-unavailable";
    if (quantity <= minQty) return "status-low";
    return "status-available";
}

async function loadProducts() {
    const productsTableBody = document.getElementById("productsTableBody");
    const inventoryTableBody = document.getElementById("inventoryTableBody");
    const storeProductBody = document.getElementById("storeProductBody");
    const offerProductSelect = document.getElementById("offerProduct");

    if (!productsTableBody && !inventoryTableBody && !storeProductBody && !offerProductSelect) return;

    try {
        const res = await apiGet("products.php");
        cachedProducts = res.data || [];

        if (productsTableBody) {
            productsTableBody.innerHTML = cachedProducts.length
                ? cachedProducts.map((p) => `
                    <tr>
                        <td>
                            <div class="product-name-cell">
                                <img class="product-thumb" src="${escapeHtml(p.image_path)}" alt="${escapeHtml(p.name)}">
                                <span>${escapeHtml(p.name)}</span>
                            </div>
                        </td>
                        <td>${escapeHtml(p.category)}</td>
                        <td>${Number(p.price).toLocaleString("en-US")} جنيه</td>
                        <td>${p.quantity}</td>
                        <td>
                            <span class="status-badge ${getProductBadgeClass(Number(p.quantity), Number(p.min_quantity ?? 5))}">
                                ${escapeHtml(p.status)}
                            </span>
                        </td>
                        <td class="actions-cell">
                            <button type="button" class="btn-action btn-edit" onclick="openEditProduct(${p.id})">تعديل</button>
                            <button type="button" class="btn-action btn-delete" onclick="deleteProduct(${p.id})">حذف</button>
                        </td>
                    </tr>
                `).join("")
                : `<tr><td colspan="6">لا توجد منتجات حتى الآن. اضغط "+ اضافه منتج" للبدء.</td></tr>`;
        }

        if (inventoryTableBody) {
            inventoryTableBody.innerHTML = cachedProducts.length
                ? cachedProducts.map((p) => {
                    const minQty = Number(p.min_quantity ?? 5);
                    return `
                        <tr>
                            <td>
                                <div class="product-name-cell">
                                    <img class="product-thumb" src="${escapeHtml(p.image_path)}" alt="${escapeHtml(p.name)}">
                                    <span>${escapeHtml(p.name)}</span>
                                </div>
                            </td>
                            <td>
                                <input type="number" min="0" value="${p.quantity}" id="qtyInput_${p.id}"
                                       style="width:82px;padding:7px;border:1px solid #e3dac6;border-radius:6px;text-align:center;">
                            </td>
                            <td>
                                <input type="number" min="0" value="${minQty}" id="minQtyInput_${p.id}"
                                       style="width:82px;padding:7px;border:1px solid #e3dac6;border-radius:6px;text-align:center;">
                            </td>
                            <td id="statusCell_${p.id}">
                                <span class="status-badge ${getProductBadgeClass(Number(p.quantity), minQty)}">
                                    ${escapeHtml(p.status)}
                                </span>
                            </td>
                            <td>
                                <button type="button" onclick="updateProductStock(${p.id})">حفظ</button>
                            </td>
                        </tr>
                    `;
                }).join("")
                : `<tr><td colspan="5">لا توجد منتجات في المخزون حالياً.</td></tr>`;
        }

        if (storeProductBody) {
            storeProductBody.innerHTML = cachedProducts.length
                ? cachedProducts.map((p) => `
                    <tr>
                        <td>${escapeHtml(p.name)}</td>
                        <td>${escapeHtml(p.category)}</td>
                        <td>${p.price} EGP</td>
                        <td>
                            <input type="number" min="0" value="${p.quantity}" id="qtyInput_${p.id}"
                                   style="width:80px;padding:6px;border:1px solid #e3dac6;border-radius:6px;text-align:center;">
                        </td>
                        <td id="statusCell_${p.id}">${escapeHtml(p.status)}</td>
                        <td>
                            <button type="button" onclick="updateProductStock(${p.id})">حفظ الكمية</button>
                        </td>
                    </tr>
                `).join("")
                : `<tr><td colspan="6">لا توجد منتجات في المخزون.</td></tr>`;
        }

        if (offerProductSelect) {
            offerProductSelect.innerHTML = `<option value="">اختر المنتج</option>` +
                cachedProducts.map((p) =>
                    `<option value="${escapeHtml(p.name)}" data-id="${p.id}" data-price="${p.price}">${escapeHtml(p.name)} (${p.price} EGP)</option>`
                ).join("");
        }
    } catch (err) {
        console.error(err);
        if (productsTableBody) {
            productsTableBody.innerHTML = `<tr><td colspan="6" style="color:#b71c1c;">تعذر تحميل المنتجات من قاعدة البيانات.</td></tr>`;
        }
        if (inventoryTableBody) {
            inventoryTableBody.innerHTML = `<tr><td colspan="5" style="color:#b71c1c;">تعذر تحميل بيانات المخزون من قاعدة البيانات.</td></tr>`;
        }
    }
}

const openAddProductBtn = document.getElementById("openAddProductBtn");
const manageProductForm = document.getElementById("manageProductForm");
const cancelManageProductBtn = document.getElementById("cancelManageProductBtn");
const manageProductQty = document.getElementById("manageProductQty");
const manageProductStatus = document.getElementById("manageProductStatus");

function resetManageProductForm() {
    if (!manageProductForm) return;
    manageProductForm.reset();
    const idEl = document.getElementById("manageProductId");
    const saveBtn = document.getElementById("saveManageProductBtn");
    if (idEl) idEl.value = "";
    if (saveBtn) saveBtn.textContent = "حفظ المنتج";
}

if (openAddProductBtn && manageProductForm) {
    openAddProductBtn.addEventListener("click", () => {
        const isEditing = Boolean(document.getElementById("manageProductId")?.value);
        if (manageProductForm.style.display === "block" && !isEditing) {
            manageProductForm.style.display = "none";
            resetManageProductForm();
        } else {
            resetManageProductForm();
            manageProductForm.style.display = "block";
            manageProductForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    });
}

if (cancelManageProductBtn && manageProductForm) {
    cancelManageProductBtn.addEventListener("click", () => {
        resetManageProductForm();
        manageProductForm.style.display = "none";
    });
}

if (manageProductStatus && manageProductQty) {
    manageProductStatus.addEventListener("change", () => {
        if (manageProductStatus.value === "غير متوفر") {
            manageProductQty.value = "0";
        } else if (Number(manageProductQty.value) <= 0) {
            manageProductQty.value = "1";
        }
    });
    manageProductQty.addEventListener("input", () => {
        manageProductStatus.value = Number(manageProductQty.value) > 0 ? "متوفر" : "غير متوفر";
    });
}

window.openEditProduct = function (id) {
    const product = cachedProducts.find((p) => Number(p.id) === Number(id));
    if (!product || !manageProductForm) return;

    document.getElementById("manageProductId").value = product.id;
    document.getElementById("manageProductName").value = product.name;
    document.getElementById("manageProductCategory").value = product.category;
    document.getElementById("manageProductPrice").value = product.price;
    document.getElementById("manageProductQty").value = product.quantity;
    document.getElementById("manageProductStatus").value = Number(product.quantity) > 0 ? "متوفر" : "غير متوفر";
    const descEl = document.getElementById("manageProductDescription");
    if (descEl) descEl.value = product.description || "";
    const saveBtn = document.getElementById("saveManageProductBtn");
    if (saveBtn) saveBtn.textContent = "حفظ التعديلات";

    manageProductForm.style.display = "block";
    manageProductForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

if (manageProductForm) {
    manageProductForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = document.getElementById("manageProductId").value.trim();
        const name = document.getElementById("manageProductName").value.trim();
        const category = document.getElementById("manageProductCategory").value.trim();
        const price = document.getElementById("manageProductPrice").value;
        const status = document.getElementById("manageProductStatus").value;
        const rawQty = Number(document.getElementById("manageProductQty").value || 0);
        const quantity = status === "غير متوفر" ? 0 : Math.max(0, rawQty);
        const description = (document.getElementById("manageProductDescription")?.value || "").trim();
        const image = document.getElementById("manageProductImage")?.files[0];

        if (!name || !category || !price) {
            showFeedback("productsFeedback", "يرجى إدخال اسم المنتج والتصنيف والسعر.", true);
            return;
        }

        const fd = new FormData();
        fd.append("action", id ? "update" : "create");
        if (id) fd.append("id", id);
        fd.append("name", name);
        fd.append("category", category);
        fd.append("price", price);
        fd.append("quantity", String(quantity));
        fd.append("description", description);
        if (image) fd.append("image", image);

        try {
            const res = await apiPostForm("products.php", fd);
            showFeedback("productsFeedback", res.message);
            resetManageProductForm();
            manageProductForm.style.display = "none";
            await loadProducts();
        } catch (err) {
            showFeedback("productsFeedback", err.message, true);
        }
    });
}

window.deleteProduct = async function (id) {
    if (!confirm("هل أنت متأكد من حذف هذا المنتج نهائياً؟")) return;
    try {
        await apiPostJson("products.php", { action: "delete", id });
        showFeedback("productsFeedback", "تم حذف المنتج بنجاح.");
        await loadProducts();
    } catch (err) {
        showFeedback("productsFeedback", err.message, true);
    }
};

window.updateProductStock = async function (id) {
    const qtyInput = document.getElementById(`qtyInput_${id}`);
    const minQtyInput = document.getElementById(`minQtyInput_${id}`);
    if (!qtyInput) return;

    const quantity = Number(qtyInput.value);
    const minQty = minQtyInput ? Number(minQtyInput.value) : 5;

    if (Number.isNaN(quantity) || quantity < 0 || Number.isNaN(minQty) || minQty < 0) {
        showFeedback("inventoryFeedback", "يرجى إدخال كمية وحد أدنى صحيحين (0 أو أكثر).", true);
        return;
    }

    try {
        const res = await apiPostJson("products.php", {
            action: "update_stock",
            id,
            quantity,
            min_quantity: minQty,
        });
        const statusCell = document.getElementById(`statusCell_${id}`);
        if (statusCell) {
            statusCell.innerHTML = `<span class="status-badge ${getProductBadgeClass(quantity, minQty)}">${escapeHtml(res.status)}</span>`;
        }
        showFeedback("inventoryFeedback", res.message || "تم تحديث المخزون في قاعدة البيانات بنجاح.");
    } catch (err) {
        showFeedback("inventoryFeedback", err.message, true);
    }
};

/* ============================================================
   3. إضافة منتج جديد (add-product.html)
   ============================================================ */
const addProductForm = document.getElementById("addProductForm");
if (addProductForm) {
    addProductForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = document.getElementById("productName").value.trim();
        const category = document.getElementById("productCategory").value.trim();
        const price = document.getElementById("productPrice").value;
        const quantity = document.getElementById("productQuantity").value;
        const description = document.getElementById("productDescription").value.trim();
        const image = document.getElementById("productImage").files[0];

        if (!name || !category || !price) {
            showFeedback("productFormFeedback", "يرجى إدخال اسم المنتج والتصنيف والسعر.", true);
            return;
        }

        const fd = new FormData();
        fd.append("action", "create");
        fd.append("name", name);
        fd.append("category", category);
        fd.append("price", price);
        fd.append("quantity", quantity || "0");
        fd.append("description", description);
        if (image) fd.append("image", image);

        try {
            const res = await apiPostForm("products.php", fd);
            let msg = res.message;
            if (res.image_stats) {
                msg += ` | تم حفظ الصورة في ${res.image_stats.path} (قبل الضغط: ${formatBytes(res.image_stats.original_size)} ← بعد الضغط: ${formatBytes(res.image_stats.compressed_size)} - توفير ${res.image_stats.saved_percent}%)`;
            }
            showFeedback("productFormFeedback", msg);
            addProductForm.reset();
        } catch (err) {
            showFeedback("productFormFeedback", err.message, true);
        }
    });
}

/* ============================================================
   4. العروض والخصومات (offers.html)
   ============================================================ */
const addOfferBtn = document.querySelector(".offers-section .section-header button");
const offerForm = document.getElementById("offerForm");

if (addOfferBtn && offerForm) {
    addOfferBtn.addEventListener("click", () => {
        offerForm.hidden = !offerForm.hidden;
    });
}

const offerProductEl = document.getElementById("offerProduct");
const offerOldPriceEl = document.getElementById("offerOldPrice");
const offerDiscountEl = document.getElementById("offerDiscount");
const offerNewPriceEl = document.getElementById("offerNewPrice");

function recalcOfferPrice() {
    if (!offerOldPriceEl || !offerDiscountEl || !offerNewPriceEl) return;
    const oldP = Number(offerOldPriceEl.value);
    const disc = Number(offerDiscountEl.value);
    if (oldP > 0 && disc > 0 && disc <= 100) {
        offerNewPriceEl.value = Math.round(oldP * (1 - disc / 100));
    }
}

if (offerProductEl) {
    offerProductEl.addEventListener("change", () => {
        const selected = offerProductEl.options[offerProductEl.selectedIndex];
        const price = selected ? Number(selected.dataset.price || 0) : 0;
        if (price > 0 && offerOldPriceEl) {
            offerOldPriceEl.value = price;
            recalcOfferPrice();
        }
    });
}
if (offerOldPriceEl) offerOldPriceEl.addEventListener("input", recalcOfferPrice);
if (offerDiscountEl) offerDiscountEl.addEventListener("input", recalcOfferPrice);

async function loadOffers() {
    const offersTableBody = document.getElementById("offersTableBody");
    if (!offersTableBody) return;

    try {
        const res = await apiGet("offers.php");
        const offers = res.data || [];

        offersTableBody.innerHTML = offers.length
            ? offers.map((o) => `
                <tr>
                    <td>
                        <div style="display:flex;align-items:center;justify-content:center;gap:8px;">
                            <img src="${escapeHtml(o.image_path)}" alt="${escapeHtml(o.name)}"
                                 style="width:44px;height:36px;object-fit:cover;border-radius:6px;">
                            <span>${escapeHtml(o.name)}</span>
                        </div>
                    </td>
                    <td>${escapeHtml(o.product_name)}</td>
                    <td>${o.discount_percent}% (${o.new_price} EGP)</td>
                    <td>${formatDate(o.start_date)}</td>
                    <td>${formatDate(o.end_date)}</td>
                    <td>
                        ${escapeHtml(o.status)}
                        <button type="button" style="background:#b71c1c;margin-right:8px;" onclick="deleteOffer(${o.id})">حذف</button>
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="6">لا توجد عروض مسجلة حالياً.</td></tr>`;
    } catch (err) {
        console.error(err);
    }
}

window.deleteOffer = async function (id) {
    if (!confirm("هل تريد حذف هذا العرض؟")) return;
    try {
        await apiPostJson("offers.php", { action: "delete", id });
        await loadOffers();
    } catch (err) {
        alert(err.message);
    }
};

const addOfferForm = document.getElementById("addOfferForm");
if (addOfferForm) {
    addOfferForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = document.getElementById("offerName").value.trim();
        const selectedOpt = offerProductEl.options[offerProductEl.selectedIndex];
        const productName = offerProductEl.value;
        const productId = selectedOpt ? (selectedOpt.dataset.id || "") : "";
        const discount = document.getElementById("offerDiscount").value;
        const oldPrice = document.getElementById("offerOldPrice").value;
        const newPrice = document.getElementById("offerNewPrice").value;
        const start = document.getElementById("offerStart").value;
        const end = document.getElementById("offerEnd").value;
        const image = document.getElementById("offerImage").files[0];

        if (end < start) {
            showFeedback("offerFormFeedback", "تاريخ النهاية يجب أن يكون بعد تاريخ البداية!", true);
            return;
        }

        const fd = new FormData();
        fd.append("action", "create");
        fd.append("name", name);
        fd.append("product_id", productId);
        fd.append("product_name", productName);
        fd.append("discount_percent", discount);
        fd.append("old_price", oldPrice);
        fd.append("new_price", newPrice);
        fd.append("start_date", start);
        fd.append("end_date", end);
        if (image) fd.append("image", image);

        try {
            const res = await apiPostForm("offers.php", fd);
            let msg = res.message;
            if (res.image_stats && res.image_stats.saved_percent > 0) {
                msg += ` (تم ضغط الصورة بنسبة ${res.image_stats.saved_percent}%)`;
            }
            showFeedback("offerFormFeedback", msg);
            addOfferForm.reset();
            if (offerForm) offerForm.hidden = true;
            await loadOffers();
        } catch (err) {
            showFeedback("offerFormFeedback", err.message, true);
        }
    });
}

/* ============================================================
   5. الطلبات والمبيعات (orders.html & sales.html) — محدثة للمرحلة الثانية
   ============================================================ */
let cachedOrders = [];
const ORDER_STATUSES = ["قيد الانتظار", "قيد التجهيز", "تم التوصيل", "ملغي"];

async function loadOrdersAndSales() {
    const ordersBody = document.getElementById("ordersTableBody");
    const salesBody = document.getElementById("salesTableBody");

    // 1. تحميل جدول الطلبات (orders.html)
    if (ordersBody) {
        try {
            const res = await apiGet("orders.php");
            cachedOrders = res.data || [];

            ordersBody.innerHTML = cachedOrders.length
                ? cachedOrders.map((o) => `
                    <tr>
                        <td>${escapeHtml(o.order_code)}</td>
                        <td>${escapeHtml(o.customer_name)}</td>
                        <td>${escapeHtml(o.customer_phone)}</td>
                        <td>${formatDate(o.created_at)}</td>
                        <td>${Number(o.total_amount).toLocaleString("en-US")} جنيه</td>
                        <td>
                            <span class="order-status ${getOrderStatusClass(o.status)}">${escapeHtml(o.status)}</span>
                        </td>
                        <td>
                            <button type="button" onclick="openOrderModal(${o.id})">عرض التفاصيل</button>
                            <button type="button" style="background:#b71c1c;" onclick="deleteOrder(${o.id})">حذف</button>
                        </td>
                    </tr>
                `).join("")
                : `<tr><td colspan="7">لا توجد طلبات مسجلة حتى الآن.</td></tr>`;
        } catch (err) {
            console.error(err);
            ordersBody.innerHTML = `<tr><td colspan="7" style="color:#b71c1c;">تعذر تحميل الطلبات من قاعدة البيانات.</td></tr>`;
        }
    }

    // 2. تحميل تقارير المبيعات (sales.html)
    if (salesBody) {
        await loadSalesReport();
    }
}

async function loadSalesReport() {
    const salesBody = document.getElementById("salesTableBody");
    if (!salesBody) return;

    try {
        const res = await apiGet("sales.php");
        const rows = res.data || [];
        const summary = res.summary || {};

        const todayEl = document.getElementById("todaySales");
        const weekEl = document.getElementById("weekSales") || document.getElementById("weakSales");
        const monthEl = document.getElementById("monthSales");

        if (todayEl) todayEl.textContent = `${Number(summary.today_sales || 0).toLocaleString("en-US")} جنيه`;
        if (weekEl) weekEl.textContent = `${Number(summary.week_sales || 0).toLocaleString("en-US")} جنيه`;
        if (monthEl) monthEl.textContent = `${Number(summary.month_sales || 0).toLocaleString("en-US")} جنيه`;

        salesBody.innerHTML = rows.length
            ? rows.map((s) => `
                <tr>
                    <td>${formatDate(s.sale_date)}</td>
                    <td>${s.orders_count}</td>
                    <td>${Number(s.total_amount).toLocaleString("en-US")} جنيه</td>
                    <td>
                        <span class="sale-source-badge ${s.manual_id ? "is-manual" : "is-orders"}">
                            ${escapeHtml(s.source)}
                        </span>
                        ${s.manual_id ? `<button type="button" style="background:#b71c1c;margin-right:6px;" onclick="deleteManualSale(${s.manual_id})">حذف</button>` : ""}
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="4">لا توجد مبيعات مسجلة حتى الآن.</td></tr>`;
    } catch (err) {
        console.error(err);
        salesBody.innerHTML = `<tr><td colspan="4" style="color:#b71c1c;">تعذر تحميل تقارير المبيعات من قاعدة البيانات.</td></tr>`;
    }
}

window.deleteManualSale = async function (id) {
    if (!confirm("هل تريد حذف عملية البيع اليدوية هذه؟")) return;
    try {
        await apiPostJson("sales.php", { action: "delete", id });
        showFeedback("salesFeedback", "تم حذف عملية البيع بنجاح.");
        await loadSalesReport();
    } catch (err) {
        showFeedback("salesFeedback", err.message, true);
    }
};

const salesBtn = document.getElementById("salesBtn");
const addSaleForm = document.getElementById("addSaleForm");
if (salesBtn && addSaleForm) {
    salesBtn.addEventListener("click", () => {
        const isHidden = getComputedStyle(addSaleForm).display === "none";
        addSaleForm.style.display = isHidden ? "flex" : "none";
        const dateInput = document.getElementById("saleDateInput");
        if (isHidden && dateInput && !dateInput.value) {
            dateInput.value = new Date().toISOString().split("T")[0];
        }
    });

    addSaleForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const sale_date = document.getElementById("saleDateInput").value.trim();
        const orders_count = Number(document.getElementById("saleOrdersInput").value);
        const total_amount = Number(document.getElementById("saleTotalInput").value);

        if (!sale_date || !orders_count || orders_count <= 0 || !total_amount || total_amount <= 0) {
            showFeedback("salesFeedback", "يرجى إدخال التاريخ وعدد الطلبات وإجمالي المبيعات بشكل صحيح.", true);
            return;
        }

        try {
            const res = await apiPostJson("sales.php", {
                action: "create",
                sale_date,
                orders_count,
                total_amount,
            });
            showFeedback("salesFeedback", res.message);
            addSaleForm.reset();
            addSaleForm.style.display = "none";
            await loadSalesReport();
        } catch (err) {
            showFeedback("salesFeedback", err.message, true);
        }
    });
}

window.openOrderModal = function (id) {
    const order = cachedOrders.find((o) => Number(o.id) === Number(id));
    const modal = document.getElementById("orderModal");
    if (!order || !modal) return;

    const itemsSummary = (order.items || [])
        .map((i) => `${i.product_name} ×${i.quantity}`)
        .join("، ") || "لا توجد عناصر";

    document.getElementById("modalOrderId").textContent = `تفاصيل الطلب #${order.order_code}`;
    const badge = document.getElementById("modalOrderBadge");
    if (badge) badge.textContent = order.status;
    document.getElementById("modalCustomerName").textContent = order.customer_name || "-";
    document.getElementById("modalCustomerPhone").textContent = order.customer_phone || "-";
    const addrEl = document.getElementById("modalCustomerAddress");
    if (addrEl) addrEl.textContent = order.customer_address || "-";
    document.getElementById("modalOrderDate").textContent = formatDate(order.created_at);
    const itemsEl = document.getElementById("modalOrderItems");
    if (itemsEl) itemsEl.textContent = itemsSummary;
    document.getElementById("modalOrderTotal").textContent = `${Number(order.total_amount).toLocaleString("en-US")} جنيه`;

    const notesRow = document.getElementById("modalNotesRow");
    const notesEl = document.getElementById("modalOrderNotes");
    if (notesRow && notesEl) {
        if (order.notes && order.notes.trim() !== "") {
            notesEl.textContent = order.notes;
            notesRow.style.display = "flex";
        } else {
            notesRow.style.display = "none";
        }
    }

    const statusSelect = document.getElementById("modalOrderStatusSelect");
    if (statusSelect) {
        statusSelect.innerHTML = ORDER_STATUSES.map(
            (st) => `<option value="${st}" ${st === order.status ? "selected" : ""}>${st}</option>`
        ).join("");
        statusSelect.onchange = async () => {
            await updateOrderStatus(order.id, statusSelect.value);
            if (badge) badge.textContent = statusSelect.value;
        };
    }

    modal.style.display = "flex";
};

function initOrderModal() {
    const modal = document.getElementById("orderModal");
    const closeBtn = document.getElementById("closeOrderModal");
    if (!modal) return;

    if (closeBtn) {
        closeBtn.addEventListener("click", () => {
            modal.style.display = "none";
        });
    }
    modal.addEventListener("click", (e) => {
        if (e.target === modal) {
            modal.style.display = "none";
        }
    });
}

window.updateOrderStatus = async function (id, status) {
    try {
        await apiPostJson("orders.php", { action: "update_status", id, status });
        showFeedback("ordersFeedback", "تم تحديث حالة الطلب بنجاح.");
        await loadOrdersAndSales();
    } catch (err) {
        showFeedback("ordersFeedback", err.message, true);
    }
};

window.deleteOrder = async function (id) {
    if (!confirm("هل تريد حذف هذا الطلب نهائياً؟")) return;
    try {
        await apiPostJson("orders.php", { action: "delete", id });
        showFeedback("ordersFeedback", "تم حذف الطلب بنجاح.");
        await loadOrdersAndSales();
    } catch (err) {
        showFeedback("ordersFeedback", err.message, true);
    }
};

/* ============================================================
   6. تقييمات العملاء (reviews.html)
   ============================================================ */
async function loadDashboardReviews() {
    const list = document.getElementById("reviewsList");
    if (!list) return;

    try {
        const res = await apiGet("reviews.php");
        const reviews = res.data || [];

        list.innerHTML = reviews.length
            ? reviews.map((r) => {
                const isApproved = Number(r.is_approved) === 1;
                const rating = Math.max(1, Math.min(5, Number(r.rating) || 5));
                const firstLetter = escapeHtml((r.customer_name || "ع").trim().charAt(0).toUpperCase());

                return `
                    <div class="review-card ${isApproved ? "is-visible" : "is-hidden"}">
                        <div class="review-card-top">
                            <div class="review-author">
                                <div class="review-avatar">${firstLetter}</div>
                                <div>
                                    <h3>${escapeHtml(r.customer_name)}</h3>
                                    <p class="review-product">${escapeHtml(r.product_name)}</p>
                                </div>
                            </div>
                            <span class="review-badge ${isApproved ? "badge-approved" : "badge-hidden"}">
                                ${isApproved ? "ظاهر في المتجر" : "مخفي (بانتظار الموافقة)"}
                            </span>
                        </div>

                        <div class="review-stars" aria-label="التقييم ${rating} من 5">
                            ${"★".repeat(rating)}<span class="stars-empty">${"☆".repeat(5 - rating)}</span>
                        </div>

                        <p class="review-comment">${escapeHtml(r.comment)}</p>

                        <div class="review-card-footer">
                            <span class="review-date">${formatDate(r.created_at)}</span>
                            <div class="review-actions">
                                <button type="button" class="btn-review-toggle ${isApproved ? "btn-hide" : "btn-show"}" onclick="toggleReview(${r.id})">
                                    ${isApproved ? "إخفاء" : "إظهار في المتجر"}
                                </button>
                                <button type="button" class="btn-review-delete" onclick="deleteReview(${r.id})">
                                    حذف
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join("")
            : `<p style="color:#7d6e60;">لا توجد تقييمات حتى الآن.</p>`;
    } catch (err) {
        console.error(err);
        list.innerHTML = `<p style="color:#b71c1c;">تعذر تحميل التقييمات من قاعدة البيانات.</p>`;
    }
}

window.toggleReview = async function (id) {
    try {
        await apiPostJson("reviews.php", { action: "toggle_approve", id });
        showFeedback("reviewsFeedback", "تم تحديث حالة التقييم بنجاح.");
        await loadDashboardReviews();
    } catch (err) {
        showFeedback("reviewsFeedback", err.message, true);
    }
};

window.deleteReview = async function (id) {
    if (!confirm("هل تريد حذف هذا التقييم نهائياً؟")) return;
    try {
        await apiPostJson("reviews.php", { action: "delete", id });
        showFeedback("reviewsFeedback", "تم حذف التقييم بنجاح.");
        await loadDashboardReviews();
    } catch (err) {
        showFeedback("reviewsFeedback", err.message, true);
    }
};

/* ============================================================
   7. بيانات المتجر (store.html)
   ============================================================ */
const storeInfoForm = document.getElementById("storeInfoForm");

async function loadStoreInfo() {
    if (!storeInfoForm) return;
    try {
        const res = await apiGet("store.php");
        const s = res.data;
        if (!s) return;

        storeInfoForm.elements["storeName"].value = s.store_name || "Vickey Store";
        storeInfoForm.elements["phone"].value = s.phone || "";
        storeInfoForm.elements["email"].value = s.email || "";
        storeInfoForm.elements["address"].value = s.address || "";
        storeInfoForm.elements["whatsapp"].value = s.whatsapp || "";
        storeInfoForm.elements["workingHours"].value = s.working_hours || "";
        storeInfoForm.elements["description"].value = s.description || "";

        const preview = document.getElementById("currentLogoPreview");
        if (preview && s.logo_path) {
            preview.innerHTML = `<img src="${escapeHtml(s.logo_path)}" alt="شعار المتجر" style="max-height:70px;border-radius:8px;border:1px solid #ece4d3;margin-top:8px;">`;
        }
    } catch (err) {
        console.error(err);
    }
}

if (storeInfoForm) {
    storeInfoForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const storeName = storeInfoForm.elements["storeName"].value.trim();
        const phone = storeInfoForm.elements["phone"].value.trim();
        const email = storeInfoForm.elements["email"].value.trim();
        const logo = storeInfoForm.elements["logo"].files[0];

        if (!storeName || !phone || !email) {
            showFeedback("storeFormFeedback", "يرجى إدخال اسم المتجر ورقم الهاتف والبريد الإلكتروني.", true);
            return;
        }
        if (logo && !logo.type.startsWith("image/")) {
            showFeedback("storeFormFeedback", "يرجى اختيار ملف صورة صالح للشعار.", true);
            return;
        }

        const fd = new FormData(storeInfoForm);
        try {
            const res = await apiPostForm("store.php", fd);
            let msg = res.message;
            if (res.image_stats && res.image_stats.saved_percent > 0) {
                msg += ` (تم ضغط الشعار بنسبة ${res.image_stats.saved_percent}%)`;
            }
            showFeedback("storeFormFeedback", msg);
            await loadStoreInfo();
        } catch (err) {
            showFeedback("storeFormFeedback", err.message, true);
        }
    });
}

/* ============================================================
   تحويل حقول رفع الصور تلقائياً إلى Drag & Drop مع معاينة فورية
   ============================================================ */
function enhanceImageFileInputs() {
    const fileInputs = document.querySelectorAll('input[type="file"][accept*="image"]');
    fileInputs.forEach((input) => {
        if (input.dataset.enhanced === "1") return;
        input.dataset.enhanced = "1";

        const zone = document.createElement("div");
        zone.className = "upload-dropzone";
        zone.innerHTML = `
            <div class="upload-placeholder" style="display:flex;flex-direction:column;align-items:center;gap:6px;">
                <div class="upload-icon">⬆</div>
                <span class="upload-title">اسحب الصورة هنا أو اضغط للاختيار</span>
                <span class="upload-hint">JPG, PNG, WebP — يتم تقليل الحجم تلقائياً دون التأثير على الجودة</span>
            </div>
            <div class="upload-preview-wrap">
                <img class="upload-preview-img" alt="معاينة الصورة">
                <div class="upload-file-meta">
                    <span class="upload-file-name"></span>
                    <span class="upload-file-size"></span>
                    <span class="upload-remove-btn" role="button" tabindex="0">إزالة الصورة</span>
                </div>
            </div>
        `;

        input.parentNode.insertBefore(zone, input);
        zone.appendChild(input);
        input.classList.add("upload-native-input");

        const previewImg = zone.querySelector(".upload-preview-img");
        const nameEl = zone.querySelector(".upload-file-name");
        const sizeEl = zone.querySelector(".upload-file-size");
        const removeBtn = zone.querySelector(".upload-remove-btn");

        const renderFile = (file) => {
            if (!file || !file.type.startsWith("image/")) {
                zone.classList.remove("has-file");
                previewImg.removeAttribute("src");
                return;
            }
            const reader = new FileReader();
            reader.onload = (ev) => {
                previewImg.src = ev.target.result;
                nameEl.textContent = file.name;
                sizeEl.textContent = `الحجم الأصلي: ${formatBytes(file.size)}`;
                zone.classList.add("has-file");
            };
            reader.readAsDataURL(file);
        };

        const clearFile = () => {
            input.value = "";
            zone.classList.remove("has-file");
            previewImg.removeAttribute("src");
        };

        zone.addEventListener("click", (e) => {
            if (e.target === removeBtn) return;
            input.click();
        });

        removeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            clearFile();
        });

        input.addEventListener("change", () => renderFile(input.files[0]));

        ["dragenter", "dragover"].forEach((evt) => {
            zone.addEventListener(evt, (e) => {
                e.preventDefault();
                zone.classList.add("is-dragover");
            });
        });

        ["dragleave", "drop"].forEach((evt) => {
            zone.addEventListener(evt, (e) => {
                e.preventDefault();
                zone.classList.remove("is-dragover");
            });
        });

        zone.addEventListener("drop", (e) => {
            const file = e.dataTransfer.files[0];
            if (!file || !file.type.startsWith("image/")) return;
            const dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            renderFile(file);
        });

        if (input.form) {
            input.form.addEventListener("reset", () => setTimeout(clearFile, 0));
        }
    });
}

/* ============================================================
   تشغيل تلقائي حسب الصفحة المفتوحة
   ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
    initOrderModal();
    loadDashboardOverview();
    loadProducts();
    loadOffers();
    loadOrdersAndSales();
    loadDashboardReviews();
    loadStoreInfo();
    enhanceImageFileInputs();
});










/* ============================================================
   إدارة محادثات العملاء في لوحة التحكم (chat.html)
   ============================================================ */
(function initAdminChat() {
    const layout = document.getElementById("adminChatLayout");
    if (!layout) return;

    const listEl = document.getElementById("adminChatList");
    const totalUnreadEl = document.getElementById("adminTotalUnread");
    const filterUnreadCountEl = document.getElementById("adminFilterUnreadCount");
    const searchInput = document.getElementById("adminChatSearch");
    const filtersWrap = document.getElementById("adminChatFilters");
    const activeNameEl = document.getElementById("activeChatName");
    const activeMetaEl = document.getElementById("activeChatMeta");
    const markUnreadBtn = document.getElementById("markUnreadBtn");
    const clearChatBtn = document.getElementById("clearChatBtn");
    const messagesEl = document.getElementById("adminChatMessages");
    const quickRepliesEl = document.getElementById("adminQuickReplies");
    const replyForm = document.getElementById("adminChatReplyForm");
    const replyInput = document.getElementById("adminChatReplyInput");

    let activeUserId = null;
    let currentFilter = "all";
    let cachedConvs = [];
    let lastMsgSig = "";

    function formatTime(ts) {
        if (!ts) return "";
        const [d, t] = String(ts).split(" ");
        return `${formatDate(d)} ${(t || "").slice(0, 5)}`;
    }

    function renderConversationList() {
        const q = (searchInput ? searchInput.value.trim().toLowerCase() : "");
        const filtered = cachedConvs.filter((c) => {
            if (currentFilter === "unread" && c.unread_admin <= 0) return false;
            if (currentFilter === "new" && c.messages_count > 0) return false;
            if (q) {
                const text = `${c.customer_name || ""} ${c.customer_email || ""} ${c.customer_phone || ""}`.toLowerCase();
                if (!text.includes(q)) return false;
            }
            return true;
        });

        if (!filtered.length) {
            listEl.innerHTML = `<p class="admin-chat-empty">لا توجد محادثات مطابقة حالياً.</p>`;
            return;
        }

        listEl.innerHTML = filtered.map((c) => {
            const isUnread = c.unread_admin > 0;
            const isActive = Number(c.user_id) === Number(activeUserId);
            const isNewCustomer = c.messages_count === 0;
            const preview = c.last_message
                ? escapeHtml(c.last_message)
                : "انضم حديثاً — لا توجد رسائل بعد";

            return `
                <div class="admin-conv-item ${isUnread ? "is-unread" : ""} ${isActive ? "is-active" : ""}" data-user-id="${c.user_id}">
                    <div class="admin-conv-top">
                        <strong>
                            ${isUnread && !isActive ? '<span class="admin-unread-dot"></span>' : ""}
                            ${escapeHtml(c.customer_name)}
                        </strong>
                        ${isUnread
                            ? `<span class="admin-unread-pill">${c.unread_admin} جديد</span>`
                            : (isNewCustomer ? `<span class="admin-new-pill">عميل جديد</span>` : "")
                        }
                    </div>
                    <div class="admin-conv-preview">${preview}</div>
                    <span class="admin-conv-time">${formatTime(c.sort_time)}</span>
                </div>
            `;
        }).join("");
    }

    async function refreshAdminChat(forceScroll = false) {
        try {
            const url = activeUserId
                ? `chat.php?role=admin&user_id=${activeUserId}`
                : `chat.php?role=admin`;
            const res = await apiGet(url);
            cachedConvs = res.conversations || [];

            const unreadChats = Number(res.total_unread_chats) || 0;
            if (totalUnreadEl) {
                totalUnreadEl.textContent = `${unreadChats} غير مقروء`;
                totalUnreadEl.hidden = unreadChats <= 0;
            }
            if (filterUnreadCountEl) {
                filterUnreadCountEl.textContent = unreadChats > 0 ? `(${unreadChats})` : "";
            }

            renderConversationList();

            if (activeUserId && res.active_user) {
                const u = res.active_user;
                activeNameEl.textContent = u.name || "عميل";
                const metaParts = [u.email || "", u.phone || "", `انضم في ${formatDate(u.created_at)}`].filter(Boolean);
                activeMetaEl.textContent = metaParts.join("  •  ");

                markUnreadBtn.hidden = false;
                clearChatBtn.hidden = false;
                quickRepliesEl.hidden = false;
                replyForm.hidden = false;

                const msgs = res.messages || [];
                const sig = `${activeUserId}|` + msgs.map((m) => m.id).join(",");
                if (sig !== lastMsgSig || forceScroll) {
                    lastMsgSig = sig;
                    messagesEl.innerHTML = msgs.length
                        ? msgs.map((m) => `
                            <div class="admin-bubble ${m.sender === "admin" ? "is-admin" : "is-customer"}">
                                <div>${escapeHtml(m.message)}</div>
                                <span class="admin-bubble-time">${formatTime(m.created_at)}</span>
                            </div>
                        `).join("")
                        : `<div class="admin-chat-placeholder">لم يرسل هذا العميل رسائل بعد. يمكنك بدء المحادثة معه من الأسفل.</div>`;
                    messagesEl.scrollTop = messagesEl.scrollHeight;
                }
            }
        } catch (err) {
            console.error("Admin chat load error:", err);
        }
    }

    listEl.addEventListener("click", (e) => {
        const item = e.target.closest("[data-user-id]");
        if (!item) return;
        activeUserId = Number(item.dataset.userId);
        lastMsgSig = "";
        refreshAdminChat(true);
        if (replyInput) replyInput.focus();
    });

    if (searchInput) {
        searchInput.addEventListener("input", renderConversationList);
    }

    if (filtersWrap) {
        filtersWrap.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-filter]");
            if (!btn) return;
            currentFilter = btn.dataset.filter;
            filtersWrap.querySelectorAll(".admin-filter-btn").forEach((b) => {
                b.classList.toggle("active", b === btn);
            });
            renderConversationList();
        });
    }

    if (quickRepliesEl) {
        quickRepliesEl.addEventListener("click", (e) => {
            const btn = e.target.closest(".admin-quick-btn");
            if (!btn || !replyInput) return;
            replyInput.value = btn.dataset.text || btn.textContent;
            replyInput.focus();
        });
    }

    replyForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeUserId) return;
        const message = replyInput.value.trim();
        if (!message) return;

        const btn = replyForm.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;

        try {
            await apiPostJson("chat.php", {
                action: "admin_reply",
                user_id: activeUserId,
                message,
            });
            replyInput.value = "";
            await refreshAdminChat(true);
        } catch (err) {
            alert(err.message);
        } finally {
            if (btn) btn.disabled = false;
        }
    });

    markUnreadBtn.addEventListener("click", async () => {
        if (!activeUserId) return;
        try {
            await apiPostJson("chat.php", { action: "mark_unread", user_id: activeUserId });
            activeUserId = null;
            lastMsgSig = "";
            activeNameEl.textContent = "اختر عميلاً للبدء";
            activeMetaEl.textContent = "ستظهر رسائل العميل هنا للرد عليها فوراً";
            markUnreadBtn.hidden = true;
            clearChatBtn.hidden = true;
            quickRepliesEl.hidden = true;
            replyForm.hidden = true;
            messagesEl.innerHTML = `<div class="admin-chat-placeholder">تم تمييز المحادثة كغير مقروءة ونقلها للأعلى باللون الأحمر.</div>`;
            await refreshAdminChat(false);
        } catch (err) {
            alert(err.message);
        }
    });

    clearChatBtn.addEventListener("click", async () => {
        if (!activeUserId || !confirm("هل تريد مسح رسائل هذه المحادثة؟ (سيبقى حساب العميل موجوداً في القائمة)")) return;
        try {
            await apiPostJson("chat.php", { action: "clear_messages", user_id: activeUserId });
            lastMsgSig = "";
            await refreshAdminChat(true);
        } catch (err) {
            alert(err.message);
        }
    });

    refreshAdminChat(false);
    setInterval(() => {
        if (!document.hidden) refreshAdminChat(false);
    }, 4000);
})();

/* ============================================================
   إظهار رابط "محادثات العملاء" + عداد الرسائل غير المقروءة في القائمة الجانبية
   ============================================================ */
(function initAdminChatSidebar() {
    const navList = document.querySelector(".sidebar .nav ul");
    if (!navList) return;

    let chatLink = navList.querySelector('a[href="chat.html"]');
    if (!chatLink) {
        const li = document.createElement("li");
        chatLink = document.createElement("a");
        chatLink.href = "chat.html";
        chatLink.textContent = "محادثات العملاء";
        li.appendChild(chatLink);

        const storeLi = navList.querySelector('a[href="store.html"]')?.closest("li");
        if (storeLi) {
            navList.insertBefore(li, storeLi);
        } else {
            navList.appendChild(li);
        }
    }

    chatLink.classList.add("sidebar-chat-link");

    let badge = chatLink.querySelector("#sidebarChatBadge");
    if (!badge) {
        const label = chatLink.textContent.trim();
        chatLink.innerHTML = `<span>${label}</span><span id="sidebarChatBadge" class="sidebar-chat-badge" hidden></span>`;
        badge = chatLink.querySelector("#sidebarChatBadge");
    }

    window.updateSidebarChatBadge = function (unreadCount) {
        if (!badge) return;
        const n = Number(unreadCount) || 0;
        if (n > 0) {
            badge.textContent = n > 99 ? "99+" : String(n);
            badge.hidden = false;
        } else {
            badge.textContent = "";
            badge.hidden = true;
        }
    };

    async function pollSidebarUnread() {
        try {
            const res = await apiGet("chat.php?role=admin");
            window.updateSidebarChatBadge(res.total_unread_msgs || 0);
        } catch (_) {}
    }

    pollSidebarUnread();
    setInterval(() => {
        if (!document.hidden) pollSidebarUnread();
    }, 4500);
})();