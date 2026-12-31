document.addEventListener("DOMContentLoaded", () => {
	// Helper for clipboard copy with error feedback
	const copyTextWithFeedback = async (btn, text) => {
		const original = btn.innerText;
		try {
			await navigator.clipboard.writeText(text);
			btn.innerText = "Copied";
		} catch {
			btn.innerText = "Failed";
		}
		setTimeout(() => {
			btn.innerText = original;
		}, 1500);
	};

	// CLI upload copy token buttons
	document.querySelectorAll(".copy-token-btn").forEach((btn) => {
		btn.addEventListener("click", () => {
			const cmd = btn.getAttribute("data-cmd");
			if (cmd) copyTextWithFeedback(btn, cmd);
		});
	});

	// Click-to-toggle blur on CLI token (mobile friendly)
	document.querySelectorAll(".blur-hover").forEach((el) => {
		el.addEventListener("click", () => {
			el.classList.toggle("revealed");
		});
	});

	// Share link copy button
	const linkInput = document.getElementById("share-link");
	const copyBtn = document.getElementById("copy-btn");
	if (linkInput && copyBtn) {
		copyBtn.addEventListener("click", () => {
			copyTextWithFeedback(copyBtn, linkInput.innerText.trim());
		});
	}

	// Localize <time> elements from UTC to visitor's local timezone in fixed YYYY-MM-DD HH:mm UTC±X format
	const pad2 = (n) => String(n).padStart(2, "0");
	const formatUtcOffset = (date) => {
		const offsetMinutes = -date.getTimezoneOffset();
		if (offsetMinutes === 0) return "UTC";
		const sign = offsetMinutes > 0 ? "+" : "-";
		const abs = Math.abs(offsetMinutes);
		const hours = Math.floor(abs / 60);
		const mins = abs % 60;
		return mins === 0
			? `UTC${sign}${hours}`
			: `UTC${sign}${hours}:${pad2(mins)}`;
	};

	document.querySelectorAll("time[datetime]").forEach((el) => {
		const dt = el.getAttribute("datetime");
		if (!dt) return;
		const parsed = new Date(dt);
		if (Number.isNaN(parsed.getTime())) return;
		const datePart = `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
		const timePart = `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
		el.textContent = `Uploaded at ${datePart} ${timePart} ${formatUtcOffset(parsed)}`;
	});

	// Progressive enhancement for Web Upload form (preserves textarea on error)
	const webUploadForm = document.getElementById("web-upload-form");
	if (webUploadForm) {
		const errorBox = document.getElementById("web-upload-error");
		const submitBtn = webUploadForm.querySelector('button[type="submit"]');
		webUploadForm.addEventListener("submit", async (e) => {
			e.preventDefault();
			if (errorBox) {
				errorBox.hidden = true;
				errorBox.textContent = "";
			}
			if (submitBtn) submitBtn.disabled = true;
			try {
				const res = await fetch(webUploadForm.action, {
					method: "POST",
					headers: { Accept: "application/json" },
					body: new FormData(webUploadForm),
				});
				const data = await res.json().catch(() => null);
				if (res.ok && data?.redirect) {
					window.location.href = data.redirect;
					return;
				}
				const msg =
					data?.error || `Upload failed (HTTP ${res.status}). Please try again.`;
				if (errorBox) {
					errorBox.textContent = msg;
					errorBox.hidden = false;
				} else {
					alert(msg);
				}
			} catch {
				if (errorBox) {
					errorBox.textContent = "Network error. Please try again.";
					errorBox.hidden = false;
				}
			} finally {
				if (submitBtn) submitBtn.disabled = false;
			}
		});
	}

	// Drag & drop of fastfetch JSON files into textarea
	const textarea = document.querySelector('textarea[name="device_info"]');
	if (textarea) {
		textarea.addEventListener("dragover", (e) => {
			e.preventDefault();
			textarea.classList.add("drag-over");
		});
		textarea.addEventListener("dragleave", (e) => {
			e.preventDefault();
			textarea.classList.remove("drag-over");
		});
		textarea.addEventListener("drop", (e) => {
			e.preventDefault();
			textarea.classList.remove("drag-over");
			const file = e.dataTransfer?.files?.[0];
			if (file) {
				const reader = new FileReader();
				reader.onload = (event) => {
					if (typeof event.target?.result === "string") {
						textarea.value = event.target.result;
					}
				};
				reader.readAsText(file);
			}
		});
	}

	// Device card note save (on blur or Enter)
	document.querySelectorAll(".card-note-form").forEach((form) => {
		const input = form.querySelector('input[name="note"]');
		const statusEl = form.querySelector(".note-status");
		if (!input) return;

		let lastSaved = input.value;
		const saveNote = async () => {
			if (input.value === lastSaved) return;
			if (statusEl) statusEl.textContent = "Saving...";
			try {
				const res = await fetch(form.action, {
					method: "POST",
					headers: { Accept: "application/json" },
					body: new URLSearchParams(new FormData(form)),
				});
				if (!res.ok) throw new Error("Save failed");
				lastSaved = input.value;
				if (statusEl) {
					statusEl.textContent = "Saved";
					setTimeout(() => {
						if (statusEl.textContent === "Saved") statusEl.textContent = "";
					}, 1500);
				}
			} catch {
				if (statusEl) statusEl.textContent = "Failed";
			}
		};

		form.addEventListener("submit", (e) => {
			e.preventDefault();
			saveNote().finally(() => input.blur());
		});
		input.addEventListener("change", () => {
			saveNote().finally(() => input.blur());
		});
	});

	// Move Up / Move Down with res.ok verification
	document.querySelectorAll("[data-move-action]").forEach((btn) => {
		btn.addEventListener("click", async () => {
			const form = btn.closest("form");
			const card = btn.closest(".card");
			const action = btn.getAttribute("data-move-action");
			if (!form || !card || !action) return;

			const sibling =
				action === "up" ? card.previousElementSibling : card.nextElementSibling;
			if (!sibling || !sibling.classList.contains("card")) return;

			btn.disabled = true;
			try {
				const res = await fetch(form.action, {
					method: "POST",
					headers: { Accept: "application/json" },
					body: new URLSearchParams({ action }),
				});
				if (!res.ok) throw new Error("Move failed");
				if (action === "up") {
					card.parentNode?.insertBefore(card, sibling);
				} else {
					card.parentNode?.insertBefore(sibling, card);
				}
			} catch {
				alert("Failed to reorder device. Please refresh and try again.");
			} finally {
				btn.disabled = false;
			}
		});
	});

	// Visibility toggle in-place without full page reload
	document.querySelectorAll("[data-visibility-btn]").forEach((btn) => {
		btn.addEventListener("click", async () => {
			const form = btn.closest("form");
			const card = btn.closest(".card");
			const hiddenInput = form?.querySelector('input[name="is_public"]');
			if (!form || !card || !hiddenInput) return;

			btn.disabled = true;
			try {
				const res = await fetch(form.action, {
					method: "POST",
					headers: { Accept: "application/json" },
					body: new URLSearchParams(new FormData(form)),
				});
				if (!res.ok) throw new Error("Toggle failed");
				const nextIsPublic = hiddenInput.value === "1";
				hiddenInput.value = nextIsPublic ? "0" : "1";
				btn.textContent = nextIsPublic ? "Make Private" : "Make Public";
				const badge = card.querySelector(".badge");
				if (badge) {
					badge.className = nextIsPublic
						? "badge badge-public"
						: "badge badge-private";
					badge.textContent = nextIsPublic ? "🌐 Public" : "🔒 Private";
				}
			} catch {
				alert("Failed to update visibility. Please refresh and try again.");
			} finally {
				btn.disabled = false;
			}
		});
	});

	// Delete confirmation + res.ok verification
	document.querySelectorAll("[data-delete-btn]").forEach((btn) => {
		let timer = null;
		btn.addEventListener("click", async () => {
			const form = btn.closest("form");
			const card = btn.closest(".card");
			if (!form || !card) return;

			if (btn.dataset.confirm !== "1") {
				btn.dataset.confirm = "1";
				btn.textContent = "Confirm";
				timer = setTimeout(() => {
					btn.dataset.confirm = "0";
					btn.textContent = "Delete";
				}, 3000);
				return;
			}

			if (timer) clearTimeout(timer);
			btn.disabled = true;
			try {
				const res = await fetch(form.action, {
					method: "POST",
					headers: { Accept: "application/json" },
				});
				if (!res.ok) throw new Error("Delete failed");
				card.remove();
			} catch {
				btn.disabled = false;
				btn.dataset.confirm = "0";
				btn.textContent = "Delete";
				alert("Failed to delete device. Please refresh and try again.");
			}
		});
	});
});
