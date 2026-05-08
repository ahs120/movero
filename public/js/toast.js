'use strict';

window.VeroToast = {
  show: function(type, message, duration = 4000) {
    let container = document.getElementById('vero-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'vero-toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `vero-toast vero-toast--${type}`;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'vero-toast-message';
    msgSpan.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'vero-toast-close';
    closeBtn.setAttribute('aria-label', 'إغلاق');
    closeBtn.innerHTML = '×';

    toast.appendChild(msgSpan);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    const removeToast = () => {
      toast.classList.add('vero-toast--out');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    };

    const timer = setTimeout(removeToast, duration);

    closeBtn.addEventListener('click', () => {
      clearTimeout(timer);
      removeToast();
    });
  }
};
