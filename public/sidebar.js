/* Sidebar kaca + rel loncat bagian untuk semua panel, dan menu bawah di HP.
   Hanya menata ulang .side yang sudah ada; pindah halaman tetap memakai go() milik tiap panel. */
(function () {
  const side = document.querySelector(".side");
  if (!side) return;
  const root = document.documentElement;
  const admin = document.body.classList.contains("induk");
  const phone = matchMedia("(max-width:860px)");
  const $ = id => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (tag === "button") e.type = "button"; if (html) e.innerHTML = html; return e; };
  const icon = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>";
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const openPage = page => side.querySelector('.nav[data-page="' + page + '"]').click();
  const isMini = () => root.classList.contains("sbmini") && !phone.matches;

  /* ---- susun isi ---- */
  const brand = side.querySelector(".brand");
  const toggle = el("button", "sbtoggle", icon('<path d="M15 6l-6 6 6 6"/>'));
  brand.append(toggle);

  let search = side.querySelector(".sidesearch");
  if (!search) {
    search = el("div", "sidesearch", icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>') + '<input id="navQ" placeholder="Cari menu..." autocomplete="off">');
    brand.after(search);
    const box = search.querySelector("input");
    box.oninput = () => {
      const q = box.value.trim().toLowerCase();
      side.querySelectorAll(".nav[data-page]").forEach(n => n.classList.toggle("hidden", !!q && !n.textContent.toLowerCase().includes(q)));
      side.querySelectorAll(".navlabel").forEach(n => n.classList.toggle("hidden", !!q));
    };
    box.onkeydown = e => {
      const first = e.key === "Enter" && side.querySelector(".nav[data-page]:not(.hidden)");
      if (first) { box.value = ""; box.oninput(); first.click(); }
    };
  }
  const q = search.querySelector("input");
  q.setAttribute("aria-label", q.placeholder.replace(/\W+$/, ""));
  search.append(el("kbd", "", "Ctrl K"));
  const find = el("button", "sbfind", icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'));
  find.dataset.tip = "Cari";
  find.setAttribute("aria-label", "Cari menu");
  search.after(find);

  const list = el("div", "sbscroll");
  const ind = el("i", "sbind off");
  list.append(ind);
  side.querySelectorAll(".navlabel,.nav").forEach(n => list.append(n));
  find.after(list);
  const items = [...list.querySelectorAll(".nav[data-page]")];
  items.forEach(n => { n.dataset.tip = n.querySelector("span").textContent; });

  /* ---- status berwarna: menyalin nilai yang sudah ada di halaman ---- */
  const text = id => $(id).textContent.trim();
  const rows = admin
    ? [["#ffc65c", "Key aktif", "key", () => text("sKeys"), "sKeys"], ["#4fe0a0", "Game terhubung", "key", () => text("sConn"), "sConn"], ["#ff86b3", "Maintenance", "maint", () => text("sMaint"), "sMaint"]]
    : [["#ffc65c", "Koneksi game", "game", () => $("st").classList.contains("ok") ? "Aktif" : "Belum", "st"], ["#4fe0a0", "Terakhir kirim", "beranda", () => text("stPub").split(/[ ,]/)[0], "stPub"], ["#ff86b3", "File terbaru", "update", () => $("updDot").classList.contains("hidden") ? "Dilihat" : "Baru", "updDot"]];
  list.append(el("div", "navlabel", "STATUS"));
  const live = (id, fn) => { new MutationObserver(fn).observe($(id), { attributes: true, childList: true, characterData: true, subtree: true }); fn(); };
  rows.forEach(([color, name, page, value, src]) => {
    const row = el("button", "sbstat", "<i></i><span></span><b></b>");
    row.style.setProperty("--c", color);
    row.querySelector("span").textContent = name;
    row.onclick = () => openPage(page);
    list.append(row);
    live(src, () => { const v = value(); row.querySelector("b").textContent = v; row.dataset.tip = name + ": " + v; });
  });

  /* ---- kartu cincin ---- */
  const ring = el("div", "sbring", '<span class="ring">' + icon('<path d="M4 8l4 4 4-6 4 6 4-4-2 10H6z"/>') + '</span><div><b></b><small></small></div><button></button>');
  list.after(ring);
  function paintRing() {
    let done, all, title, note, label, page;
    if (admin) {
      done = parseInt(text("sConn")) || 0;
      all = parseInt(text("sKeys").split("/")[1]) || 0;
      [title, note, label, page] = ["Terhubung", done + " dari " + all + " key", "Key baru", "key"];
    } else {
      all = 3;
      done = ["s1", "s2", "s3"].filter(id => $(id).classList.contains("done")).length;
      [title, note, label, page] = done === all ? ["Setup selesai", "Semua langkah beres", "Lihat", "beranda"] : ["Setup game", done + " dari 3 langkah", "Lanjut", $("s1").classList.contains("done") ? "beranda" : "game"];
    }
    ring.style.setProperty("--p", all ? Math.min(100, done / all * 100) : 0);
    ring.querySelector("b").textContent = title;
    ring.querySelector("small").textContent = note;
    ring.querySelector("button").textContent = label;
    ring.querySelector("button").onclick = () => openPage(page);
    ring.dataset.tip = title + ": " + note;
  }
  (admin ? ["sKeys", "sConn"] : ["s1", "s2", "s3"]).forEach(id => live(id, paintRing));

  /* ---- akun ---- */
  const pill = document.querySelector(".userpill");
  const foot = el("div", "sbfoot", '<span class="sbava">K<img src="/api/logo" alt="" onerror="this.remove()"><i></i></span><div class="sbinfo"></div>');
  const logout = $("logout");
  logout.setAttribute("aria-label", "Keluar");
  foot.querySelector(".sbinfo").append(pill.querySelector("b"), pill.querySelector("small"));
  foot.append(logout);
  ring.after(foot);
  pill.remove();
  const lamp = foot.querySelector("i");
  if ($("st")) live("st", () => { lamp.classList.toggle("warn", !$("st").classList.contains("ok")); lamp.title = text("st"); });
  // key adalah kunci login: yang tampil hanya ujungnya, aman saat layar direkam
  if ($("who")) live("who", () => { const t = $("who").textContent; if (t.length > 14 && !t.includes("•")) $("who").textContent = t.slice(0, 5) + "••••-" + t.slice(-4); });

  /* ---- rel putih ---- */
  const rail = el("div", "sbrail");
  const railTop = el("button", "top");
  const railName = el("em");
  rail.append(railTop, railName);
  side.append(rail);
  railTop.onclick = () => { if (phone.matches) setOpen(false); scrollTo({ top: 0, behavior: "smooth" }); };
  let railKey = "";
  function paintRail() {
    if (!current) return;
    const cards = [...document.querySelectorAll('[data-section="' + current.dataset.page + '"] .card:not(.hidden)')].filter(c => c.querySelector(".ch h2"));
    const names = cards.map(c => c.querySelector(".ch h2").textContent);
    const key = current.dataset.page + "|" + names.join("|");
    if (key === railKey) return;
    railKey = key;
    railTop.innerHTML = current.querySelector("svg").outerHTML;
    railTop.dataset.tip = "Ke atas: " + current.dataset.tip;
    railTop.setAttribute("aria-label", railTop.dataset.tip);
    railName.textContent = current.dataset.tip;
    rail.querySelectorAll("button:not(.top)").forEach(b => b.remove());
    if (cards.length > 1) cards.forEach((card, i) => {
      const pic = card.querySelector(".ch .ic svg");
      const b = el("button", "", pic ? pic.outerHTML : String(i + 1));
      b.dataset.tip = names[i];
      b.setAttribute("aria-label", "Ke bagian " + names[i]);
      b.onclick = () => {
        rail.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
        if (phone.matches) setOpen(false);
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        card.classList.remove("sbflash");
        void card.offsetWidth;
        card.classList.add("sbflash");
      };
      railName.before(b);
    });
  }

  /* ---- penanda aktif ---- */
  let current = null;
  function place() {
    const show = current && !current.classList.contains("hidden");
    ind.classList.toggle("off", !show);
    if (show) ind.style.transform = "translateY(" + current.offsetTop + "px)";
  }
  function follow() {
    const now = items.find(n => n.classList.contains("on"));
    if (now && now !== current) {
      items.forEach(n => n === now ? n.setAttribute("aria-current", "page") : n.removeAttribute("aria-current"));
      current = now;
      const top = now.offsetTop, h = now.offsetHeight;
      if (top < list.scrollTop + 14) list.scrollTop = top - 14;
      else if (top + h > list.scrollTop + list.clientHeight - 14) list.scrollTop = top + h - list.clientHeight + 14;
    }
    place();
    paintRail();
    if (current) quick.forEach(([b, page]) => b.classList.toggle("on", page === current.dataset.page));
  }
  const watch = new MutationObserver(follow);
  items.forEach(n => watch.observe(n, { attributes: true, attributeFilter: ["class"] }));
  document.querySelectorAll("[data-section] .card").forEach(c => new MutationObserver(paintRail).observe(c, { attributes: true, attributeFilter: ["class"] }));
  new ResizeObserver(place).observe(list);
  items.forEach(n => n.addEventListener("click", () => { if (phone.matches) setOpen(false); }));

  /* ---- buka / ringkas ---- */
  const dock = el("nav", "dock");
  dock.setAttribute("aria-label", "Menu cepat");
  const marked = items.filter(n => n.dataset.dock);
  const quick = (marked.length ? marked : items).slice(0, 4).map(n => {
    const b = el("button", "", n.querySelector("svg").outerHTML);
    b.append(n.dataset.dock || n.dataset.tip);
    b.onclick = () => openPage(n.dataset.page);
    dock.append(b);
    return [b, n.dataset.page];
  });
  const menu = el("button", "", icon('<path d="M5 7h14M5 12h14M5 17h9"/>') + "Semua");
  menu.setAttribute("aria-label", "Buka semua menu");
  dock.append(menu);
  document.getElementById("app").append(dock);
  const dim = el("button", "sbdim");
  dim.setAttribute("aria-label", "Tutup menu");
  dim.tabIndex = -1;
  side.after(dim);
  const tip = el("div");
  tip.id = "sbtip";
  document.body.append(tip);
  function setMini(on) {
    root.classList.toggle("sbmini", on);
    sync();
  }
  function setOpen(on) {
    root.classList.toggle("sbopen", on);
    sync();
    (on ? toggle : menu).focus({ preventScroll: true });
  }
  function sync() {
    const open = phone.matches ? root.classList.contains("sbopen") : !root.classList.contains("sbmini");
    toggle.dataset.tip = (open ? "Ringkas" : "Perluas") + "  Ctrl B";
    toggle.setAttribute("aria-label", phone.matches ? "Tutup menu" : open ? "Ringkas sidebar" : "Perluas sidebar");
    toggle.setAttribute("aria-expanded", open);
    menu.setAttribute("aria-expanded", root.classList.contains("sbopen"));
    tip.classList.remove("show");
    place();
  }
  function flip() {
    if (phone.matches) return setOpen(!root.classList.contains("sbopen"));
    const mini = !root.classList.contains("sbmini");
    store.set("kaiiSidebar", mini ? "mini" : "full");
    setMini(mini);
  }
  function seek() {
    if (phone.matches) setOpen(true); else if (isMini()) flip();
    q.focus();
    q.select();
  }
  toggle.addEventListener("click", flip);
  find.addEventListener("click", seek);
  menu.addEventListener("click", () => setOpen(true));
  dim.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && root.classList.contains("sbopen")) return setOpen(false);
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !side.offsetWidth) return;
    const k = e.key.toLowerCase();
    if (k === "k") { e.preventDefault(); seek(); }
    else if (k === "b") { e.preventDefault(); flip(); }
  });
  phone.addEventListener("change", () => { root.classList.remove("sbopen"); sync(); });
  setMini(store.get("kaiiSidebar") === "mini");
  follow();

  /* ---- petunjuk nama: semua saat ringkas, rel saja saat lebar ---- */
  function showTip(e) {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (!t || phone.matches || !(isMini() || rail.contains(t) || t === toggle)) return tip.classList.remove("show");
    const r = t.getBoundingClientRect();
    tip.textContent = t.dataset.tip;
    tip.style.left = side.getBoundingClientRect().right + 8 + "px";
    tip.style.top = r.top + r.height / 2 + "px";
    tip.classList.add("show");
  }
  side.addEventListener("mouseover", showTip);
  side.addEventListener("focusin", showTip);
  ["mouseleave", "focusout"].forEach(n => side.addEventListener(n, () => tip.classList.remove("show")));
  list.addEventListener("scroll", () => tip.classList.remove("show"));
})();
