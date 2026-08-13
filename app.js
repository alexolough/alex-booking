// Shared client-side helpers

async function checkAuth() {
  try {
    const res = await fetch('/api/me');
    if (!res.ok) return null;
    const data = await res.json();
    return data.user;
  } catch {
    return null;
  }
}

// Simple language switcher (basic demonstration)
document.querySelectorAll('.lang-switch button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    // In a full i18n setup this would load translations.
    // For now we keep English as primary.
    console.log('Language switched to:', btn.dataset.lang);
  });
});
