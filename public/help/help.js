// Print button on the help pages (kept out of the HTML so the pages work under a strict CSP).
document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));
