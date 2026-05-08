"use strict";

/**
 * promoCodes.js
 * Admin dashboard: CRUD for promo codes via the /api/admin/promo-codes API.
 * CSP-safe — no inline event handlers.
 */
(function () {
  function getCsrf() {
    var main = document.querySelector("main[data-csrf]");
    if (main) return main.getAttribute("data-csrf");
    var hidden = document.getElementById("promo-csrf");
    if (hidden) return hidden.value;
    return window.__csrfToken || window.__CSRF || "";
  }

  async function apiFetch(method, url, body) {
    var opts = {
      method: method,
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": getCsrf(),
      },
      credentials: "same-origin",
    };
    if (body) opts.body = JSON.stringify(body);
    var res = await fetch(url, opts);
    return res.json();
  }

  // ── Load & Render Codes ──
  async function loadCodes() {
    var tbody = document.getElementById("promo-tbody");
    if (!tbody) return;
    try {
      var data = await apiFetch("GET", "/api/admin/promo-codes");
      if (!data.success) throw new Error(data.message);

      if (!data.codes || data.codes.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--gray-500);">لا توجد أكواد خصم بعد</td></tr>';
        return;
      }

      tbody.innerHTML = data.codes
        .map(function (c) {
          var available = c.maxUsage - c.usedCount;
          var discountLabel =
            c.discountType === "percentage"
              ? c.discountValue + "%"
              : Number(c.discountValue).toLocaleString("en-US") + " ج.م";

          return (
            '<tr style="border-bottom:1px solid var(--surface-glass-border);">' +
            '<td style="padding:12px 14px; color:var(--gray-50); font-weight:700; letter-spacing:1px;">' +
            c.code +
            "</td>" +
            '<td style="padding:12px 14px; color:var(--gray-300);">' +
            Number(c.maxUsage).toLocaleString("en-US") +
            "</td>" +
            '<td style="padding:12px 14px; color:' +
            (available > 0 ? "var(--success, #32c878)" : "#f87171") +
            ';">' +
            Number(available).toLocaleString("en-US") +
            "</td>" +
            '<td style="padding:12px 14px; color:var(--primary-400);">' +
            discountLabel +
            "</td>" +
            '<td style="padding:12px 14px;">' +
            '<span style="padding:3px 10px; border-radius:12px; font-size:0.78rem; font-weight:600; background:' +
            (c.isActive ? "rgba(50,200,120,0.15)" : "rgba(220,38,38,0.15)") +
            "; color:" +
            (c.isActive ? "#32c878" : "#f87171") +
            ';">' +
            (c.isActive ? "مفعّل" : "متوقف") +
            "</span>" +
            "</td>" +
            '<td style="padding:12px 14px; text-align:center;">' +
            '<div style="display:flex; gap:8px; justify-content:center;">' +
            '<button class="promo-edit-btn" data-id="' +
            c._id +
            '" data-code="' +
            c.code +
            '" data-type="' +
            (c.discountType || "percentage") +
            '" data-value="' +
            c.discountValue +
            '" data-max="' +
            c.maxUsage +
            '" data-expires="' +
            (c.expiresAt ? c.expiresAt.slice(0, 10) : "") +
            '" style="padding:5px 12px; border-radius:6px; border:1px solid var(--surface-glass-border); background:var(--surface); color:var(--gray-300); cursor:pointer; font-size:0.82rem;">تعديل</button>' +
            '<button class="promo-toggle-btn" data-id="' +
            c._id +
            '" style="padding:5px 12px; border-radius:6px; border:1px solid var(--surface-glass-border); background:var(--surface); color:' +
            (c.isActive ? "#facc32" : "#32c878") +
            '; cursor:pointer; font-size:0.82rem;">' +
            (c.isActive ? "إيقاف" : "تشغيل") +
            "</button>" +
            '<button class="promo-delete-btn" data-id="' +
            c._id +
            '" style="padding:5px 12px; border-radius:6px; border:1px solid rgba(220,38,38,0.3); background:rgba(220,38,38,0.08); color:#f87171; cursor:pointer; font-size:0.82rem;">حذف</button>' +
            "</div>" +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      // Bind button events
      document.querySelectorAll(".promo-edit-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          openEditModal(btn);
        });
      });
      document.querySelectorAll(".promo-toggle-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          toggleCode(btn.getAttribute("data-id"));
        });
      });
      document.querySelectorAll(".promo-delete-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          deleteCode(btn.getAttribute("data-id"));
        });
      });
    } catch (e) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="text-align:center; padding:24px; color:#f87171;">فشل تحميل الأكواد.</td></tr>';
    }
  }

  // ── Modal Open/Close ──
  function openAddModal() {
    var titleEl = document.getElementById("promo-modal-title");
    if (titleEl) titleEl.textContent = "إضافة كود خصم";
    var idEl = document.getElementById("promo-edit-id");
    if (idEl) idEl.value = "";
    var codeEl = document.getElementById("promo-code");
    if (codeEl) codeEl.value = "";
    var typeEl = document.getElementById("promo-type");
    if (typeEl) typeEl.value = "percentage";
    var valEl = document.getElementById("promo-value");
    if (valEl) valEl.value = "";
    var maxEl = document.getElementById("promo-max");
    if (maxEl) maxEl.value = "";
    var expiresEl = document.getElementById("promo-expires");
    if (expiresEl) expiresEl.value = "";
    var errEl = document.getElementById("promo-modal-error");
    if (errEl) errEl.style.display = "none";
    var overlay = document.getElementById("promo-modal-overlay");
    if (overlay) overlay.style.display = "flex";
  }

  function openEditModal(btn) {
    var titleEl = document.getElementById("promo-modal-title");
    if (titleEl) titleEl.textContent = "تعديل كود الخصم";
    var idEl = document.getElementById("promo-edit-id");
    if (idEl) idEl.value = btn.getAttribute("data-id");
    var codeEl = document.getElementById("promo-code");
    if (codeEl) codeEl.value = btn.getAttribute("data-code");
    var typeEl = document.getElementById("promo-type");
    if (typeEl) typeEl.value = btn.getAttribute("data-type");
    var valEl = document.getElementById("promo-value");
    if (valEl) valEl.value = btn.getAttribute("data-value");
    var maxEl = document.getElementById("promo-max");
    if (maxEl) maxEl.value = btn.getAttribute("data-max");
    var expiresEl = document.getElementById("promo-expires");
    if (expiresEl) expiresEl.value = btn.getAttribute("data-expires");
    var errEl = document.getElementById("promo-modal-error");
    if (errEl) errEl.style.display = "none";
    var overlay = document.getElementById("promo-modal-overlay");
    if (overlay) overlay.style.display = "flex";
  }

  function closeModal() {
    var overlay = document.getElementById("promo-modal-overlay");
    if (overlay) overlay.style.display = "none";
  }

  // ── Save (Add or Edit) ──
  async function savePromo() {
    var id = (document.getElementById("promo-edit-id") || {}).value;
    var code = (
      (document.getElementById("promo-code") || {}).value || ""
    ).trim();
    var type = (document.getElementById("promo-type") || {}).value || "";
    var value = (document.getElementById("promo-value") || {}).value || "";
    var max = (document.getElementById("promo-max") || {}).value || "";
    var expires = (document.getElementById("promo-expires") || {}).value || "";
    var errEl = document.getElementById("promo-modal-error");

    if (!code || !value || !max) {
      if (errEl) {
        errEl.textContent = "يرجى ملء جميع الحقول الإلزامية.";
        errEl.style.display = "block";
      }
      return;
    }

    var body = {
      code: code,
      discountType: type,
      discountValue: Number(value),
      maxUsage: Number(max),
    };
    if (expires) body.expiresAt = expires;

    var isEdit = !!id;
    var url = isEdit
      ? "/api/admin/promo-codes/" + id
      : "/api/admin/promo-codes";
    var method = isEdit ? "PUT" : "POST";

    var data = await apiFetch(method, url, body);
    if (data.success) {
      closeModal();
      loadCodes();
    } else {
      if (errEl) {
        errEl.textContent = data.message || "حدث خطأ.";
        errEl.style.display = "block";
      }
    }
  }

  // ── Toggle Active ──
  async function toggleCode(id) {
    await apiFetch("PATCH", "/api/admin/promo-codes/" + id + "/toggle", {});
    loadCodes();
  }

  // ── Delete ──
  async function deleteCode(id) {
    if (!confirm("هل أنت متأكد من حذف هذا الكود؟")) return;
    await apiFetch("DELETE", "/api/admin/promo-codes/" + id);
    loadCodes();
  }

  // ── Init ──
  document.addEventListener("DOMContentLoaded", function () {
    loadCodes();

    var addBtn = document.getElementById("btn-add-promo");
    if (addBtn) addBtn.addEventListener("click", openAddModal);

    var submitBtn = document.getElementById("promo-modal-submit");
    if (submitBtn) submitBtn.addEventListener("click", savePromo);

    var cancelBtn = document.getElementById("promo-modal-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);

    var overlay = document.getElementById("promo-modal-overlay");
    if (overlay) {
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) closeModal();
      });
    }
  });
})();
