/* Sidebar kaca melengkung untuk panel pembeli dan panel admin.
   Hanya menata ulang .side yang sudah ada; pindah halaman tetap memakai go() milik tiap panel. */
(function () {
  const side = document.querySelector(".side");
  if (!side) return;
  const root = document.documentElement;
  const admin = document.body.classList.contains("induk");
  const phone = matchMedia("(max-width:860px)");
  const $ = id => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (tag === "button") e.type = "button"; if (html) e.innerHTML = html; return e; };
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

  /* ---- susun isi ---- */
  const brand = side.querySelector(".brand");
  const toggle = el("button", "sbtoggle", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v14M20 12H9M13 8l-4 4 4 4"/></svg>');
  brand.append(toggle);

  const user = el("div", "sbuser", '<span class="sbava">K<img src="/api/logo" alt="" onerror="this.remove()"><i></i></span><div class="sbinfo"><div></div></div>');
 
  const pill = document.querySelector(".userpill");
  const info = user.querySelector(".sbinfo");
  info.firstChild.append(pill.querySelector("b"), el("em", "", admin ? "ADMIN" : "PEMBELI"));
  info.append(pill.querySelector("small"));
  brand.after(user);

  const search = side.querySelector(".sidesearch");
  const list = el("div", "sbscroll");
  [...side.querySelectorAll(".navlabel,.nav")].forEach(n => list.append(n));
  (search || user).after(list);

  const note = el("button", "sbnote", '<span><small>INFO</small><b></b><em></em></span><span class="sbgem"><svg viewBox="0 0 34 54" aria-hidden="true"><path d="M17 1L2 29l15 8z" fill="#c9ccff"/><path d="M17 1l15 28-15 8z" fill="#7d86f2"/><path d="M2 32l15 21V40z" fill="#8f97fb"/><path d="M32 32L17 53V40z" fill="#4d55c4"/></svg></span>');
  list.after(note);

  const foot = el("div", "sbfoot");
  const last = side.querySelector('.nav[data-page="' + (admin ? "setting" : "server") + '"]');
  const label = last.previousElementSibling;
  if (label && label.classList.contains("navlabel")) label.remove();
  const logout = $("logout");
  logout.className = "nav";
  logout.removeAttribute("title");
  logout.append(el("span", "", "Keluar"));
  foot.append(last, logout);
  note.after(foot);
  pill.remove();

  const menu = el("button", "icbtn sbmenu", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h16"/></svg>');
  menu.setAttribute("aria-label", "Buka menu");
  document.querySelector(".topbar").prepend(menu);
  const dim = el("button", "sbdim");
  dim.setAttribute("aria-label", "Tutup menu");
  dim.tabIndex = -1;
  side.after(dim);
  const tip = el("div");
  tip.id = "sbtip";
  document.body.append(tip);

  /* ---- bentuk melengkung: sisi kanan menyempit di tengah ---- */
  const glass = el("div", "sbglass");
  side.prepend(glass);
  side.insertAdjacentHTML("afterbegin", '<svg class="sbedge" aria-hidden="true"><defs><linearGradient id="sbstroke" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".9"/><stop offset=".35" stop-color="#b9bcff" stop-opacity=".45"/><stop offset=".6" stop-color="#ffd9c4" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity=".95"/></linearGradient></defs><path/></svg>');
  const edge = side.querySelector(".sbedge path");
  function shape() {
    const w = side.offsetWidth, h = side.offsetHeight;
    if (!w || !h) return;
    const r = 20, d = w - (w < 150 ? 7 : 14);
    const p = `M${r} 0H${w - r}Q${w} 0 ${w} ${r}C${w} ${h * .2} ${d} ${h * .26} ${d} ${h * .52}C${d} ${h * .76} ${w} ${h * .82} ${w} ${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
    edge.setAttribute("d", p);
    glass.style.clipPath = `path("${p}")`;
  }
  new ResizeObserver(shape).observe(side);

  /* ---- buka / ringkas ---- */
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
    toggle.dataset.tip = open ? "Ringkas" : "Perluas";
    toggle.setAttribute("aria-label", phone.matches ? "Tutup menu" : open ? "Ringkas sidebar" : "Perluas sidebar");
    toggle.setAttribute("aria-expanded", open);
    menu.setAttribute("aria-expanded", root.classList.contains("sbopen"));
    tip.classList.remove("show");
  }
  toggle.addEventListener("click", () => {
    if (phone.matches) return setOpen(false);
    const mini = !root.classList.contains("sbmini");
    store.set("kaiiSidebar", mini ? "mini" : "full");
    setMini(mini);
  });
  menu.addEventListener("click", () => setOpen(true));
  dim.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && root.classList.contains("sbopen")) setOpen(false); });
  phone.addEventListener("change", () => { root.classList.remove("sbopen"); sync(); });
  setMini(store.get("kaiiSidebar") === "mini");

  /* ---- submenu: loncat ke kartu di dalam halaman ---- */
  const cards = page => [...document.querySelectorAll('[data-section="' + page + '"] .card')].filter(c => c.querySelector(".ch h2") && !c.classList.contains("hidden"));
  const items = [...side.querySelectorAll(".nav[data-page]")];
  const subs = new Map();
  items.forEach(nav => {
    nav.dataset.tip = nav.querySelector("span").textContent;
    if (cards(nav.dataset.page).length < 2) return;
    nav.append(el("i", "chev"));
    const sub = el("div", "sbsub", "<div><div></div></div>");
    nav.after(sub);
    subs.set(nav, sub);
  });
  logout.dataset.tip = "Keluar";
  function openSub(nav) {
    subs.forEach((sub, n) => {
      const on = n === nav;
      sub.classList.toggle("open", on);
      n.classList.toggle("open", on);
      n.setAttribute("aria-expanded", on);
    });
    const sub = subs.get(nav);
    if (!sub) return;
    const box = sub.firstChild.firstChild;
    box.textContent = "";
    cards(nav.dataset.page).forEach(card => {
      const b = el("button");
      b.textContent = card.querySelector(".ch h2").textContent;
      b.onclick = () => {
        box.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
        if (phone.matches) setOpen(false);
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        card.classList.remove("sbflash");
        void card.offsetWidth;
        card.classList.add("sbflash");
      };
      box.append(b);
    });
    // gulir daftar supaya submenu yang baru terbuka terlihat
    setTimeout(() => {
      const a = nav.getBoundingClientRect(), z = sub.getBoundingClientRect(), v = list.getBoundingClientRect();
      const need = Math.min(z.bottom - v.bottom + 6, a.top - v.top - 4);
      if (need > 0) list.scrollBy({ top: need, behavior: "smooth" });
    }, 320);
  }
  let current = null;
  function follow() {
    const now = items.find(n => n.classList.contains("on"));
    items.forEach(n => n === now ? n.setAttribute("aria-current", "page") : n.removeAttribute("aria-current"));
    if (now === current) return;
    current = now;
    openSub(now);
    if (now && list.contains(now)) {
      const a = now.getBoundingClientRect(), v = list.getBoundingClientRect();
      if (a.top < v.top) list.scrollTop -= v.top - a.top + 4;
      else if (a.bottom > v.bottom) list.scrollTop += a.bottom - v.bottom + 4;
    }
  }
  // capture: dijalankan sebelum go(), jadi tahu apakah menu ini memang sudah aktif
  items.forEach(nav => nav.addEventListener("click", () => {
    const again = nav === current;
    if (again && subs.has(nav) && !(root.classList.contains("sbmini") && !phone.matches)) return openSub(nav.classList.contains("open") ? null : nav);
    if (phone.matches) setOpen(false);
  }, true));
  const watch = new MutationObserver(follow);
  items.forEach(n => watch.observe(n, { attributes: true, attributeFilter: ["class"] }));
  follow();

  // saat mencari, submenu disembunyikan supaya hasilnya jelas
  const q = $("navQ");
  if (q) q.addEventListener("input", () => openSub(q.value.trim() ? null : current));

  /* ---- kartu info dan titik status ---- */
  const dotOf = $(admin ? "maintDot" : "updDot");
  function paintNote() {
    const hot = !dotOf.classList.contains("hidden");
    const t = admin ? ["MAINTENANCE", hot ? "Sedang aktif" : "Panel pembeli normal"] : ["RBXM FILE", hot ? "Ada versi baru!" : "Lihat versi terbaru"];
    note.classList.toggle("hot", hot);
    note.querySelector("b").textContent = t[0];
    note.querySelector("em").textContent = t[1];
    note.dataset.tip = t[0] + ": " + t[1];
    note.setAttribute("aria-label", note.dataset.tip);
  }
  new MutationObserver(paintNote).observe(dotOf, { attributes: true, attributeFilter: ["class"] });
  paintNote();
  note.addEventListener("click", () => side.querySelector('.nav[data-page="' + (admin ? "maint" : "update") + '"]').click());

  const state = $("st"), lamp = user.querySelector("i");
  if (state) {
    const paintLamp = () => { lamp.classList.toggle("warn", !state.classList.contains("ok")); lamp.title = state.textContent; };
    new MutationObserver(paintLamp).observe(state, { attributes: true, childList: true });
    paintLamp();
  }

  // key adalah kunci login: yang tampil hanya ujungnya, aman saat layar direkam
  const who = $("who");
  if (who) {
    const mask = () => { const t = who.textContent; if (t.length > 14 && !t.includes("•")) who.textContent = t.slice(0, 5) + "••••-" + t.slice(-4); };
    new MutationObserver(mask).observe(who, { childList: true });
    mask();
  }

  /* ---- petunjuk nama saat ringkas ---- */
  function showTip(e) {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (!t || phone.matches || !root.classList.contains("sbmini")) return tip.classList.remove("show");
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
