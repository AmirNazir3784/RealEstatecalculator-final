(function () {
  const form = document.getElementById('enquiry-form');
  if (!form) return;
  const prepare = document.getElementById('prepare-enquiry');
  const draft = document.getElementById('enquiry-draft');
  const output = document.getElementById('draft-output');
  const status = document.getElementById('enquiry-status');
  const copyBtn = document.getElementById('copy-enquiry-draft');
  const field = id => document.getElementById(id).value.trim();
  form.addEventListener('submit', event => { event.preventDefault(); });
  form.addEventListener('input', () => {
    output.hidden = true;
    draft.value = '';
    status.textContent = '';
  });
  prepare.disabled = false;
  prepare.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    if (!field('enquiry-message')) {
      status.textContent = 'Please enter a message, not just spaces.';
      document.getElementById('enquiry-message').focus();
      return;
    }
    const topic = field('enquiry-topic');
    const body = [
      `Inquiry: ${topic}`,
      field('enquiry-name') ? `Name: ${field('enquiry-name')}` : '',
      field('enquiry-email') ? `Reply email: ${field('enquiry-email')}` : '',
      '', field('enquiry-message')
    ].filter((line, index) => line || index === 3).join('\n');
    draft.value = body;
    output.hidden = false;
    status.textContent = 'Opening your email app to send to support@everyrealestatecalculator.com. You can also copy the message below.';
    if (typeof window !== 'undefined' && window.location) {
      const mailto = `mailto:support@everyrealestatecalculator.com?subject=${encodeURIComponent(topic)}&body=${encodeURIComponent(body)}`;
      window.location.href = mailto;
    }
  });
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      if (!draft.value) return;
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(draft.value).then(() => {
          status.textContent = 'Message copied to clipboard. Send it to support@everyrealestatecalculator.com.';
        }).catch(() => {
          draft.focus();
          draft.select();
          status.textContent = 'Draft selected. Press Ctrl+C or Cmd+C to copy.';
        });
      } else {
        draft.focus();
        draft.select();
        status.textContent = 'Draft selected. Press Ctrl+C or Cmd+C to copy.';
      }
    });
  }
})();
