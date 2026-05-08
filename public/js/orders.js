"use strict";

/**
 * ── STATUS TRANSITION MAP (mirrors server-side logic) ──
 */
const STATUS_TRANSITIONS = {
  pending_review: ["pending_preparation", "cancelled"],
  pending_preparation: ["pending_delivery", "cancelled"],
  pending_delivery: ["completed", "cancelled"],
  completed: [],
  cancelled: ["pending_review"], // superadmin only
};

/**
 * Applies a quick date filter to the orders filter form.
 * @param {string} type - 'today' | '7days' | 'thisMonth'
 */
function applyQuickFilter(type) {
  var fromInput = document.getElementById("fromDate");
  var toInput = document.getElementById("toDate");
  var today = new Date();

  var formatDate = function (date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  };

  if (type === "today") {
    fromInput.value = formatDate(today);
    toInput.value = formatDate(today);
  } else if (type === "7days") {
    var past = new Date(today);
    past.setDate(today.getDate() - 6);
    fromInput.value = formatDate(past);
    toInput.value = formatDate(today);
  } else if (type === "thisMonth") {
    var firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    fromInput.value = formatDate(firstDay);
    toInput.value = formatDate(today);
  }

  document.getElementById("filterForm").submit();
}

document.addEventListener("DOMContentLoaded", function () {
  // ── Quick-filter buttons (data-filter attribute — CSP safe) ──
  document.querySelectorAll(".quick-filter-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyQuickFilter(btn.getAttribute("data-filter"));
    });
  });

  // ── Order row click → navigate to order detail ──
  document.querySelectorAll(".order-row").forEach(function (row) {
    row.addEventListener("click", function () {
      var orderId = row.getAttribute("data-id");
      if (orderId) {
        window.location.href = "/orders/" + orderId;
      }
    });

    row.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        var orderId = row.getAttribute("data-id");
        if (orderId) {
          window.location.href = "/orders/" + orderId;
        }
      }
    });
  });

  // ── Status update form (used on order detail page) ──
  var updateStatusForm = document.getElementById("updateStatusForm");
  if (updateStatusForm) {
    updateStatusForm.addEventListener("submit", async function (e) {
      e.preventDefault();

      var btn = document.getElementById("updateStatusBtn");
      if (btn) btn.disabled = true;

      var orderId = document.getElementById("orderId").value;
      var status = document.getElementById("statusSelect").value;

      try {
        var res = await fetch("/orders/" + orderId + "/status", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": window.__CSRF,
          },
          body: JSON.stringify({ status: status, _csrf: window.__CSRF }),
        });

        var data = await res.json();

        if (!res.ok || !data.success) {
          VeroToast.show("error", data.message || "حدث خطأ أثناء تحديث الحالة");
          if (btn) btn.disabled = false;
          return;
        }

        window.location.reload();
      } catch (err) {
        VeroToast.show("error", "خطأ في الاتصال بالخادم");
        if (btn) btn.disabled = false;
      }
    });
  }
});
