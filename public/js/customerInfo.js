'use strict';

/**
 * customerInfo.js
 *
 * Handles Step 1: Customer info form
 *   - Leaflet map location picker
 *   - Governorate → Area cascading dropdowns
 *   - Client-side validation
 *   - Server-side session creation + customer info save
 */

(function () {
  // ── Helper: read CSRF token from cookie ──────────────
  function getCsrf() {
    return sessionStorage.getItem('vero_csrf_token') || '';
  }

  function getSessionId() {
    return sessionStorage.getItem('vero_session_id') || '';
  }

  // ── Helper: API call ────────────────────────────────
  async function api(method, path, body) {
    const opts = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': getCsrf(),
      },
      credentials: 'same-origin',
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch('/api/public' + path, opts);
    return res.json();
  }

  // ── Init: create session on first visit ─────────────
  async function ensureSession() {
    if (getSessionId()) return; // already have one

    try {
      const res = await fetch('/api/public/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (data.success) {
        sessionStorage.setItem('vero_session_id', data.sessionId);
        sessionStorage.setItem('vero_csrf_token', data.csrfToken);
        // FIX Bug#5: vero_sid cookie is now set server-side (httpOnly) by publicApiController.startSession()
        //            Removed: document.cookie = 'vero_sid=...' — that was accessible to JS (XSS risk)
      }
    } catch (e) {
      console.error('Session start failed', e);
    }
  }

  // CHANGE TASK 3C: Replace single-button geolocation with dual-mode location picker
  /**
   * Initializes the dual-mode location picker:
   *  - Auto: uses browser Geolocation API
   *  - Manual: Leaflet map click sets lat/lng
   */
  function initLocationPicker() {
    const latEl = document.getElementById('lat');
    const lngEl = document.getElementById('lng');
    const autoBtn = document.getElementById('btn-auto-location');
    const mapEl = document.getElementById('leaflet-map');
    const status = document.getElementById('geo-status');
    if (!mapEl) return;

    // Initialize Leaflet map centered on Egypt
    const map = L.map('leaflet-map').setView([26.8206, 30.8025], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '\u00a9 OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    let marker = null;

    /**
     * Shows a status message below the auto-location button.
     * @param {string} type - 'success' | 'warning' | 'info'
     * @param {string} msg
     */
    function showGeoStatus(type, msg) {
      if (!msg) { status.style.display = 'none'; return; }
      status.textContent = msg;
      status.className = 'geo-status' + (type ? ' geo-status--' + type : '');
      status.style.display = 'block';
    }

    /**
     * Updates hidden inputs and map marker with given coordinates.
     * @param {number} lat
     * @param {number} lng
     */
    function setLocation(lat, lng) {
      // Server-side will also validate, but validate client-side too
      if (!isFinite(lat) || Math.abs(lat) > 90 || !isFinite(lng) || Math.abs(lng) > 180) return;
      latEl.value = lat.toFixed(6);
      lngEl.value = lng.toFixed(6);
      const latlng = L.latLng(lat, lng);
      if (marker) {
        marker.setLatLng(latlng);
      } else {
        marker = L.marker(latlng).addTo(map);
      }
      map.setView(latlng, 14);
    }

    // Manual: click on map
    map.on('click', function(e) { setLocation(e.latlng.lat, e.latlng.lng); });

    // Auto: browser geolocation
    if (autoBtn) {
      autoBtn.addEventListener('click', function () {
        if (!navigator.geolocation) {
          showGeoStatus('warning', 'المتصفح لا يدعم تحديد الموقع.');
          return;
        }
        autoBtn.disabled = true;
        autoBtn.textContent = 'جاري التحديد...';
        navigator.geolocation.getCurrentPosition(
          function(pos) {
            setLocation(pos.coords.latitude, pos.coords.longitude);
            showGeoStatus('success', 'تم تحديد موقعك بنجاح.');
            autoBtn.disabled = false;
            autoBtn.textContent = 'تحديث الموقع 🔄';
          },
          function(err) {
            showGeoStatus('warning', 'تعذّر التحديد التلقائي. حدد موقعك يدوياً على الخريطة.');
            autoBtn.disabled = false;
            autoBtn.textContent = 'تحديد موقعي تلقائياً 📍';
          },
          { timeout: 10000, maximumAge: 60000 }
        );
      });
    }
  }

  // ── Cascading Dropdowns ─────────────────────────────
  function initDropdowns() {
    const govSelect = document.getElementById('governorate');
    const areaSelect = document.getElementById('area');

    govSelect.addEventListener('change', function () {
      const selected = govSelect.options[govSelect.selectedIndex];
      const areasJson = selected.getAttribute('data-areas');

      areaSelect.innerHTML = '<option value="">اختر المنطقة</option>';

      if (areasJson) {
        const areas = JSON.parse(areasJson);
        areas.forEach(function (a) {
          const opt = document.createElement('option');
          opt.value = a;
          opt.textContent = a;
          areaSelect.appendChild(opt);
        });
        areaSelect.disabled = false;
      } else {
        areaSelect.disabled = true;
      }
    });
  }

  // ── Client Validation ───────────────────────────────
  function validateForm() {
    let valid = true;
    const fields = [
      { id: 'fullName', check: (v) => v.length >= 3, msg: 'الاسم يجب أن يكون 3 أحرف على الأقل.' },
      { id: 'primaryPhone', check: (v) => /^01[0125]\d{8}$/.test(v), msg: 'رقم الهاتف غير صحيح.' },
      { id: 'governorate', check: (v) => v !== '', msg: 'اختر المحافظة.' },
      { id: 'area', check: (v) => v !== '', msg: 'اختر المنطقة.' },
      { id: 'detailedAddress', check: (v) => v.length >= 5, msg: 'العنوان يجب أن يكون 5 أحرف على الأقل.' },
      { id: 'buildingName', check: (v) => v.length > 0, msg: 'اسم أو رقم المبنى مطلوب.' },
      { id: 'floorNumber', check: (v) => v.length > 0, msg: 'رقم الطابق مطلوب.' },
      { id: 'apartmentNumber', check: (v) => v.length > 0, msg: 'رقم الشقة مطلوب.' },
    ];

    fields.forEach(function (f) {
      const el = document.getElementById(f.id);
      const errEl = document.getElementById(f.id + '-error');
      const val = el.value.trim();

      if (!f.check(val)) {
        el.classList.add('error');
        if (errEl) errEl.textContent = f.msg;
        valid = false;
      } else {
        el.classList.remove('error');
        if (errEl) errEl.textContent = '';
      }
    });

    // Optional secondary phone validation
    const secPhone = document.getElementById('secondaryPhone').value.trim();
    const secErr = document.getElementById('secondaryPhone-error');
    if (secPhone && !/^01[0125]\d{8}$/.test(secPhone)) {
      document.getElementById('secondaryPhone').classList.add('error');
      if (secErr) secErr.textContent = 'رقم الهاتف غير صحيح.';
      valid = false;
    } else {
      document.getElementById('secondaryPhone').classList.remove('error');
      if (secErr) secErr.textContent = '';
    }

    return valid;
  }

  // ── Form Submission ─────────────────────────────────
  function initForm() {
    const form = document.getElementById('customer-info-form');
    const btn = document.getElementById('btn-submit-info');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      if (!validateForm()) return;

      btn.disabled = true;
      btn.querySelector('.btn-text').textContent = 'جاري الحفظ...';

      try {
        const body = {
          sessionId: getSessionId(),
          customer: {
            fullName: document.getElementById('fullName').value.trim(),
            primaryPhone: document.getElementById('primaryPhone').value.trim(),
            secondaryPhone: document.getElementById('secondaryPhone').value.trim() || null,
          },
          address: {
            location: {
              lat: parseFloat(document.getElementById('lat').value) || null,
              lng: parseFloat(document.getElementById('lng').value) || null,
            },
            governorate: document.getElementById('governorate').value,
            area: document.getElementById('area').value,
            detailedAddress: document.getElementById('detailedAddress').value.trim(),
            landmark: document.getElementById('landmark').value.trim() || null,
            buildingName: document.getElementById('buildingName').value.trim(),
            floorNumber: document.getElementById('floorNumber').value.trim(),
            apartmentNumber: document.getElementById('apartmentNumber').value.trim(),
          },
        };

        const result = await api('PUT', '/session/customer-info', body);

        if (result.success) {
          window.location.href = '/order/products';
        } else {
          VeroToast.show('error', result.message || 'حدث خطأ. حاول مرة أخرى.'); // FIX Bug#2: was missing message arg
          btn.disabled = false;
          btn.querySelector('.btn-text').textContent = 'طلب توصيل';
        }
      } catch (err) {
        console.error(err);
        VeroToast.show('error', 'حدث خطأ في الاتصال. حاول مرة أخرى.'); // FIX Bug#2: was missing message arg
        btn.disabled = false;
        btn.querySelector('.btn-text').textContent = 'طلب توصيل';
      }
    });
  }

  // ── Init ──────────────────────────────────
  document.addEventListener('DOMContentLoaded', async function () {
    await ensureSession();
    initLocationPicker(); // CHANGE TASK 3C: replaced initGeolocation() with initLocationPicker()
    initDropdowns();
    initForm();
  });
})();
