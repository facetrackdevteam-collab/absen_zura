const CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbyIXX5O68DSXGcQEWXvOnn1mKXDGtpuj4aGUdJiMy5dtOnDt6Ir_dVxQcCc-mIV7-UG/exec",
  KANTOR_LAT: -7.665708,
  KANTOR_LON: 109.714254,
  RADIUS_MAKS_METER: 15.0,
  MIN_FACE_SIMILARITY: 0.78,
  DEMO_USERS: {
    "ADMIN-001": {
      id: "ADMIN-001",
      nama: "Budi Santoso",
      jabatan: "Staff Operasional",
      pin: "1234",
      status: "Aktif",
      statusFace: "Belum Daftar",
      fotoUrl: ""
    }
  }
};

const state = {
  user: null,
  usersMap: { ...CONFIG.DEMO_USERS },
  gps: { ok: false, jarak: null, lat: null, lon: null, accuracy: null },
  face: { verified: false, score: 0, enrolled: false, statusText: "Belum Daftar", fotoUrl: "" },
  stream: null,
  activeCameraMode: null, // "user" | "admin" | null
  prevFrameData: null
};

const el = {
  viewLogin: document.getElementById("view-login"),
  viewMain: document.getElementById("view-main"),
  loginId: document.getElementById("login-id"),
  loginPin: document.getElementById("login-pin"),
  btnLogin: document.getElementById("btn-login"),
  loginPesan: document.getElementById("login-pesan"),
  liveClock: document.getElementById("live-clock"),
  gpsBadge: document.getElementById("gps-badge"),
  gpsDetail: document.getElementById("gps-detail"),
  btnCekGps: document.getElementById("btn-cek-gps"),
  video: document.getElementById("camera-video"),
  canvas: document.getElementById("camera-canvas"),
  cameraPlaceholder: document.getElementById("camera-placeholder"),
  btnBukaKamera: document.getElementById("btn-buka-kamera"),
  btnVerifikasiFace: document.getElementById("btn-verifikasi-face"),
  faceBadge: document.getElementById("face-badge"),
  absenKeterangan: document.getElementById("absen-keterangan"),
  absenPesan: document.getElementById("absen-pesan"),
  btnAbsenList: document.querySelectorAll(".btn-absen"),
  navBtns: document.querySelectorAll(".nav-btn"),
  tabPanels: document.querySelectorAll(".tab-panel"),
  rekapanList: document.getElementById("rekapan-list"),
  btnRefreshRekapan: document.getElementById("btn-refresh-rekapan"),
  profilNama: document.getElementById("profil-nama"),
  profilId: document.getElementById("profil-id"),
  profilJabatan: document.getElementById("profil-jabatan"),
  profilStatus: document.getElementById("profil-status"),
  profilFace: document.getElementById("profil-face"),
  btnLogout: document.getElementById("btn-logout"),
  gantiPinLama: document.getElementById("ganti-pin-lama"),
  gantiPinBaru: document.getElementById("ganti-pin-baru"),
  btnGantiPin: document.getElementById("btn-ganti-pin"),
  kelolaAkunPesan: document.getElementById("kelola-akun-pesan"),
  cardTambahKaryawan: document.getElementById("card-tambah-karyawan"),
  baruId: document.getElementById("baru-id"),
  baruNama: document.getElementById("baru-nama"),
  baruJabatan: document.getElementById("baru-jabatan"),
  baruPin: document.getElementById("baru-pin"),
  btnTambahKaryawan: document.getElementById("btn-tambah-karyawan"),
  // Panel khusus Admin: daftar wajah karyawan
  cardDaftarFaceAdmin: document.getElementById("card-daftar-face-admin"),
  adminPilihKaryawan: document.getElementById("admin-pilih-karyawan"),
  adminVideo: document.getElementById("admin-camera-video"),
  adminCanvas: document.getElementById("admin-camera-canvas"),
  adminPlaceholder: document.getElementById("admin-camera-placeholder"),
  btnAdminBukaKamera: document.getElementById("btn-admin-buka-kamera"),
  btnAdminDaftarFace: document.getElementById("btn-admin-daftar-face"),
  adminFacePesan: document.getElementById("admin-face-pesan")
};

function isAdminUser(user = state.user) {
  return Boolean(user && String(user.id || "").trim().toUpperCase().startsWith("ADMIN"));
}

function apiJsonp(params = {}, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const cbName = `zuraCb_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const script = document.createElement("script");
    const url = new URL(CONFIG.APPS_SCRIPT_URL);

    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });
    url.searchParams.set("callback", cbName);

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timeout menghubungi Apps Script."));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      delete window[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[cbName] = data => {
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("Gagal memuat respons Apps Script."));
    };

    script.src = url.toString();
    document.body.appendChild(script);
  });
}

function setAbsenFeedback(msg, isError = false) {
  if (!el.absenPesan) return;
  el.absenPesan.style.color = isError ? "#dc2626" : "#0f766e";
  el.absenPesan.textContent = msg;
}

function setLoginFeedback(msg, isError = true) {
  if (!el.loginPesan) return;
  el.loginPesan.style.color = isError ? "#dc2626" : "#0f766e";
  el.loginPesan.textContent = msg;
}

function setKelolaAkunFeedback(msg, isError = false) {
  if (!el.kelolaAkunPesan) return;
  el.kelolaAkunPesan.style.color = isError ? "#dc2626" : "#0f766e";
  el.kelolaAkunPesan.textContent = msg;
}

function setAdminFaceFeedback(msg, isError = false) {
  if (!el.adminFacePesan) return;
  el.adminFacePesan.style.color = isError ? "#dc2626" : "#0f766e";
  el.adminFacePesan.textContent = msg;
}

function sinkronkanStatusFaceUser_(user) {
  if (!user) return;
  const serverStatus = String(user.statusFace || "").trim();
  const hasLocalVector = Boolean(localStorage.getItem(`zura_face_${user.id}`));
  const isRegistered = serverStatus.toLowerCase() === "terdaftar" || hasLocalVector;

  state.face.enrolled = isRegistered;
  state.face.statusText = serverStatus || (hasLocalVector ? "Terdaftar (Lokal)" : "Belum Daftar");
  state.face.fotoUrl = String(user.fotoUrl || "").trim();
}

async function sinkronkanKonfigurasiDanKaryawan() {
  try {
    const [dataP, dataK] = await Promise.all([
      apiJsonp({ mode: "pengaturan" }).catch(() => null),
      apiJsonp({ mode: "karyawan" }).catch(() => null)
    ]);

    if (dataP && dataP.status === "ok" && dataP.pengaturan) {
      const p = dataP.pengaturan;
      if (typeof p.kantorLat === "number") CONFIG.KANTOR_LAT = p.kantorLat;
      if (typeof p.kantorLon === "number") CONFIG.KANTOR_LON = p.kantorLon;
      if (typeof p.radiusMaksMeter === "number" && p.radiusMaksMeter > 0) {
        CONFIG.RADIUS_MAKS_METER = p.radiusMaksMeter;
      }
    }

    if (dataK && dataK.status === "ok" && Array.isArray(dataK.karyawan) && dataK.karyawan.length) {
      const nextMap = {};
      for (const k of dataK.karyawan) {
        const id = String(k.id || "").trim().toUpperCase();
        if (!id) continue;
        nextMap[id] = {
          id,
          nama: String(k.nama || "").trim(),
          jabatan: String(k.jabatan || "Karyawan").trim(),
          pin: String(k.pin || "1234").trim(),
          status: String(k.status || "Aktif").trim(),
          statusFace: String(k.statusFace || k.status_face || "Belum Daftar").trim(),
          fotoUrl: String(k.fotoUrl || k.foto_url || "").trim()
        };
      }
      state.usersMap = nextMap;
      if (state.user && state.usersMap[state.user.id]) {
        state.user = state.usersMap[state.user.id];
        sinkronkanStatusFaceUser_(state.user);
        renderProfil();
        renderFaceStatus();
      }
      if (isAdminUser()) isiDropdownKaryawanAdmin();
    }
  } catch (_) {}
}

function mulaiJam() {
  const render = () => {
    const now = new Date();
    const tgl = now.toLocaleDateString("id-ID", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta"
    });
    const jam = now.toLocaleTimeString("id-ID", {
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Jakarta"
    });
    if (el.liveClock) el.liveClock.textContent = `${tgl} • ${jam} WIB`;
  };
  render();
  setInterval(render, 1000);
}

async function handleLogin() {
  const idInput = (el.loginId ? el.loginId.value : "").trim().toUpperCase();
  const pinInput = (el.loginPin ? el.loginPin.value : "").trim();
  if (!idInput || !pinInput) {
    setLoginFeedback("Harap isi ID Karyawan dan PIN.", true);
    return;
  }

  if (el.btnLogin) el.btnLogin.disabled = true;
  await sinkronkanKonfigurasiDanKaryawan();
  if (el.btnLogin) el.btnLogin.disabled = false;

  const user = state.usersMap[idInput] || CONFIG.DEMO_USERS[idInput];
  if (!user || String(user.pin) !== pinInput) {
    setLoginFeedback("ID Karyawan atau PIN salah. (Admin: ADMIN-001 / 1234)", true);
    return;
  }
  if (String(user.status).toLowerCase() !== "aktif") {
    setLoginFeedback("Akun karyawan tidak aktif.", true);
    return;
  }

  state.user = user;
  state.face.verified = false;
  state.face.score = 0;
  sinkronkanStatusFaceUser_(user);

  setLoginFeedback("", false);
  if (el.loginPin) el.loginPin.value = "";
  if (el.viewLogin) el.viewLogin.classList.remove("active");
  if (el.viewMain) el.viewMain.classList.add("active");

  renderProfil();
  renderFaceStatus();
  cekLokasiGPS();
  muatRekapan();
}

async function handleTambahKaryawan() {
  if (!isAdminUser()) {
    setKelolaAkunFeedback("Hanya akun ADMIN yang boleh menambah karyawan baru.", true);
    return;
  }

  const id = (el.baruId ? el.baruId.value : "").trim().toUpperCase();
  const nama = (el.baruNama ? el.baruNama.value : "").trim();
  const jabatan = (el.baruJabatan ? el.baruJabatan.value : "Karyawan").trim() || "Karyawan";
  const pin = (el.baruPin ? el.baruPin.value : "").trim();

  if (!id || !nama || pin.length < 4) {
    setKelolaAkunFeedback("Isi ID Karyawan, Nama, dan PIN minimal 4 digit.", true);
    return;
  }

  if (el.btnTambahKaryawan) el.btnTambahKaryawan.disabled = true;
  setKelolaAkunFeedback("Menyimpan ke Data_Karyawan...", false);

  try {
    const res = await apiJsonp({ mode: "daftar_karyawan", id, nama, jabatan, pin });
    if (!res || res.status !== "ok") {
      throw new Error((res && res.message) || "Gagal menyimpan karyawan.");
    }
    await sinkronkanKonfigurasiDanKaryawan();
    if (el.baruId) el.baruId.value = "";
    if (el.baruNama) el.baruNama.value = "";
    if (el.baruJabatan) el.baruJabatan.value = "";
    if (el.baruPin) el.baruPin.value = "";
    setKelolaAkunFeedback(`Berhasil: ${id} (${nama}) tersimpan di Data_Karyawan.`, false);
  } catch (err) {
    setKelolaAkunFeedback(err.message || "Gagal menambah karyawan.", true);
  } finally {
    if (el.btnTambahKaryawan) el.btnTambahKaryawan.disabled = false;
  }
}

async function handleGantiPin() {
  if (!state.user) return;
  const pinLama = (el.gantiPinLama ? el.gantiPinLama.value : "").trim();
  const pinBaru = (el.gantiPinBaru ? el.gantiPinBaru.value : "").trim();
  if (!pinLama || pinBaru.length < 4) {
    setKelolaAkunFeedback("Masukkan PIN lama dan PIN baru (minimal 4 digit).", true);
    return;
  }

  if (el.btnGantiPin) el.btnGantiPin.disabled = true;
  setKelolaAkunFeedback("Memperbarui PIN...", false);

  try {
    const res = await apiJsonp({ mode: "update_pin", id: state.user.id, pinLama, pinBaru });
    if (!res || res.status !== "ok") {
      throw new Error((res && res.message) || "Gagal memperbarui PIN.");
    }
    await sinkronkanKonfigurasiDanKaryawan();
    if (el.gantiPinLama) el.gantiPinLama.value = "";
    if (el.gantiPinBaru) el.gantiPinBaru.value = "";
    setKelolaAkunFeedback("PIN baru berhasil diperbarui di Data_Karyawan.", false);
  } catch (err) {
    setKelolaAkunFeedback(err.message || "Gagal memperbarui PIN.", true);
  } finally {
    if (el.btnGantiPin) el.btnGantiPin.disabled = false;
  }
}

function handleLogout() {
  tutupKamera();
  state.user = null;
  state.face.verified = false;
  state.face.score = 0;
  state.face.enrolled = false;
  state.face.statusText = "Belum Daftar";
  setKelolaAkunFeedback("", false);
  setAdminFaceFeedback("", false);
  if (el.viewMain) el.viewMain.classList.remove("active");
  if (el.viewLogin) el.viewLogin.classList.add("active");
}

function pindahTab(tabId) {
  if (state.activeCameraMode === "admin" && tabId !== "tab-profil") {
    tutupKamera();
  }
  el.navBtns.forEach(btn => btn.classList.toggle("active", btn.dataset.tab === tabId));
  el.tabPanels.forEach(panel => panel.classList.toggle("active", panel.id === tabId));
  if (tabId === "tab-rekapan") muatRekapan();
  if (tabId === "tab-profil" && isAdminUser()) isiDropdownKaryawanAdmin();
}

function renderProfil() {
  if (!state.user) return;
  const admin = isAdminUser();
  if (el.profilNama) el.profilNama.textContent = state.user.nama;
  if (el.profilId) el.profilId.textContent = state.user.id;
  if (el.profilJabatan) el.profilJabatan.textContent = state.user.jabatan;
  if (el.profilStatus) el.profilStatus.textContent = state.user.status;
  if (el.profilFace) {
    el.profilFace.textContent = state.face.enrolled ? `Terdaftar (${state.face.statusText})` : "Belum Terdaftar";
  }
  if (el.cardTambahKaryawan) {
    el.cardTambahKaryawan.classList.toggle("hidden", !admin);
  }
  if (el.cardDaftarFaceAdmin) {
    el.cardDaftarFaceAdmin.classList.toggle("hidden", !admin);
    if (admin) isiDropdownKaryawanAdmin();
  }
}

function isiDropdownKaryawanAdmin() {
  if (!el.adminPilihKaryawan) return;
  const prevVal = el.adminPilihKaryawan.value;
  const list = Object.values(state.usersMap || {});
  el.adminPilihKaryawan.innerHTML =
    `<option value="">-- Pilih ID / Nama Karyawan --</option>` +
    list.map(k => {
      const faceLabel = k.statusFace && k.statusFace.toLowerCase() === "terdaftar" ? "✓" : "Belum Daftar";
      return `<option value="${k.id}">${k.id} - ${k.nama} (${faceLabel})</option>`;
    }).join("");
  if (prevVal && state.usersMap[prevVal]) el.adminPilihKaryawan.value = prevVal;
}

function hitungJarakMeter(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = deg => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function ambilSatuSampelGPS(timeoutMs = 7000) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: Number(pos.coords.accuracy || 999) }),
      err => reject(err),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

async function cekLokasiGPS() {
  if (!el.gpsBadge || !el.gpsDetail || !el.btnCekGps) return;
  el.gpsBadge.className = "badge badge-neutral";
  el.gpsBadge.textContent = "Mengecek...";
  el.btnCekGps.disabled = true;

  if (!navigator.geolocation) {
    el.gpsBadge.className = "badge badge-danger";
    el.gpsBadge.textContent = "GPS Tidak Didukung";
    el.btnCekGps.disabled = false;
    return;
  }

  const sampel = [];
  for (let i = 0; i < 3; i++) {
    try {
      const s = await ambilSatuSampelGPS(6500);
      sampel.push(s);
      if (s.accuracy <= 8) break;
    } catch (_) {}
  }
  el.btnCekGps.disabled = false;

  if (!sampel.length) {
    state.gps = { ok: false, jarak: null, lat: null, lon: null, accuracy: null };
    el.gpsBadge.className = "badge badge-danger";
    el.gpsBadge.textContent = "Lokasi Ditolak/Gagal";
    el.gpsDetail.textContent = "Aktifkan GPS dan izinkan akses lokasi di HP.";
    return;
  }

  sampel.sort((a, b) => a.accuracy - b.accuracy);
  const terbaik = sampel[0];
  const jarak = hitungJarakMeter(CONFIG.KANTOR_LAT, CONFIG.KANTOR_LON, terbaik.lat, terbaik.lon);
  const dalamArea = jarak <= CONFIG.RADIUS_MAKS_METER;
  state.gps = { ok: dalamArea, jarak, lat: terbaik.lat, lon: terbaik.lon, accuracy: terbaik.accuracy };

  el.gpsBadge.className = dalamArea ? "badge badge-success" : "badge badge-danger";
  el.gpsBadge.textContent = `${dalamArea ? "Dalam Area" : "Di Luar Area"} (${jarak.toFixed(1)} m)`;
  el.gpsDetail.textContent = `Jarak ${jarak.toFixed(1)} m (maks. ${CONFIG.RADIUS_MAKS_METER} m, akurasi ±${Math.round(terbaik.accuracy)} m).`;
}

const FACE_RULES = { MIN_LUMA: 50, MAX_EUCLIDEAN_DIST: 0.42, SAMPLES_ENROLL: 3 };

function renderFaceStatus() {
  if (!el.faceBadge) return;
  if (state.face.verified) {
    el.faceBadge.className = "badge badge-success";
    el.faceBadge.textContent = `Terverifikasi (${Math.round(state.face.score * 100)}%)`;
  } else if (state.face.enrolled) {
    el.faceBadge.className = "badge badge-neutral";
    el.faceBadge.textContent = "Terdaftar • Belum Scan";
  } else {
    el.faceBadge.className = "badge badge-warning";
    el.faceBadge.textContent = "Belum Terdaftar (Hubungi Admin)";
  }
  renderProfil();
}

async function bukaKamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setAbsenFeedback("Kamera tidak didukung di browser ini.", true);
    return;
  }
  try {
    tutupKamera();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
      audio: false
    });
    state.stream = stream;
    state.activeCameraMode = "user";
    state.prevFrameData = null;
    if (el.video) el.video.srcObject = stream;
    if (el.cameraPlaceholder) el.cameraPlaceholder.classList.add("hidden");
    setAbsenFeedback("Kamera aktif.", false);
  } catch (_) {
    setAbsenFeedback("Gagal mengakses kamera. Pastikan izin kamera aktif.", true);
  }
}

async function bukaKameraAdmin() {
  if (!isAdminUser()) {
    setAdminFaceFeedback("Akses khusus Admin.", true);
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setAdminFaceFeedback("Kamera tidak didukung di browser ini.", true);
    return;
  }
  try {
    tutupKamera();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
      audio: false
    });
    state.stream = stream;
    state.activeCameraMode = "admin";
    state.prevFrameData = null;
    if (el.adminVideo) el.adminVideo.srcObject = stream;
    if (el.adminPlaceholder) el.adminPlaceholder.classList.add("hidden");
    setAdminFaceFeedback("Kamera admin aktif. Arahkan ke wajah karyawan.", false);
  } catch (_) {
    setAdminFaceFeedback("Gagal membuka kamera admin. Pastikan izin aktif.", true);
  }
}

function tutupKamera() {
  if (state.stream) {
    state.stream.getTracks().forEach(t => t.stop());
    state.stream = null;
  }
  state.activeCameraMode = null;
  state.prevFrameData = null;
  if (el.video) el.video.srcObject = null;
  if (el.adminVideo) el.adminVideo.srcObject = null;
  if (el.cameraPlaceholder) el.cameraPlaceholder.classList.remove("hidden");
  if (el.adminPlaceholder) el.adminPlaceholder.classList.remove("hidden");
}

function normalisasiL2(vec) {
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm ? vec.map(v => v / norm) : vec.map(() => 0);
}

function jarakEuclidean(a, b) {
  if (!a || !b || a.length !== b.length) return 999;
  return Math.sqrt(a.reduce((acc, v, i) => acc + (v - b[i]) ** 2, 0));
}

function rataRataVektor(vectors) {
  const len = vectors[0].length;
  const avg = new Array(len).fill(0);
  for (const vec of vectors) for (let i = 0; i < len; i++) avg[i] += vec[i];
  return normalisasiL2(avg.map(v => v / vectors.length));
}

function ekstrakFiturWajahAkurat() {
  if (state.activeCameraMode !== "user" || !state.stream || !el.video || !el.canvas) {
    return { ok: false, alasan: "Buka kamera terlebih dahulu." };
  }
  const vw = el.video.videoWidth || 320;
  const vh = el.video.videoHeight || 320;
  if (!vw || !vh) return { ok: false, alasan: "Video belum siap." };

  const grid = 24;
  el.canvas.width = grid;
  el.canvas.height = grid;
  const ctx = el.canvas.getContext("2d");
  ctx.drawImage(el.video, vw * 0.225, vh * 0.225, vw * 0.55, vh * 0.55, 0, 0, grid, grid);
  const px = ctx.getImageData(0, 0, grid, grid).data;
  const gray = [];
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    gray.push(l);
    sum += l;
  }
  if (sum / gray.length < FACE_RULES.MIN_LUMA) return { ok: false, alasan: "Pencahayaan terlalu gelap." };
  return { ok: true, vector: normalisasiL2(gray.map(v => v / 255)) };
}

function ekstrakFiturWajahAdmin() {
  if (state.activeCameraMode !== "admin" || !state.stream || !el.adminVideo || !el.adminCanvas) {
    return { ok: false, alasan: "Buka kamera admin terlebih dahulu." };
  }
  const vw = el.adminVideo.videoWidth || 320;
  const vh = el.adminVideo.videoHeight || 320;
  if (!vw || !vh) return { ok: false, alasan: "Video admin belum siap." };

  const grid = 24;
  el.adminCanvas.width = grid;
  el.adminCanvas.height = grid;
  const ctx = el.adminCanvas.getContext("2d");
  ctx.drawImage(el.adminVideo, vw * 0.225, vh * 0.225, vw * 0.55, vh * 0.55, 0, 0, grid, grid);
  const px = ctx.getImageData(0, 0, grid, grid).data;
  const gray = [];
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    gray.push(l);
    sum += l;
  }
  if (sum / gray.length < FACE_RULES.MIN_LUMA) return { ok: false, alasan: "Pencahayaan terlalu gelap." };
  return { ok: true, vector: normalisasiL2(gray.map(v => v / 255)) };
}

async function daftarWajahOlehAdmin() {
  if (!isAdminUser()) {
    setAdminFaceFeedback("Hanya Admin yang dapat mendaftarkan wajah.", true);
    return;
  }
  const targetId = (el.adminPilihKaryawan ? el.adminPilihKaryawan.value : "").trim().toUpperCase();
  if (!targetId) {
    setAdminFaceFeedback("Pilih karyawan terlebih dahulu.", true);
    return;
  }
  if (state.activeCameraMode !== "admin" || !state.stream || !el.adminVideo || !el.adminCanvas) {
    setAdminFaceFeedback("Buka kamera admin terlebih dahulu.", true);
    return;
  }

  const samples = [];
  for (let i = 0; i < FACE_RULES.SAMPLES_ENROLL; i++) {
    const res = ekstrakFiturWajahAdmin();
    if (!res.ok) return setAdminFaceFeedback(res.alasan, true);
    samples.push(res.vector);
    setAdminFaceFeedback(`Merekam wajah ${targetId} (${i + 1}/${FACE_RULES.SAMPLES_ENROLL})...`, false);
    await new Promise(r => setTimeout(r, 350));
  }

  const vw = el.adminVideo.videoWidth || 640;
  const vh = el.adminVideo.videoHeight || 640;
  el.adminCanvas.width = vw;
  el.adminCanvas.height = vh;
  const ctx = el.adminCanvas.getContext("2d");
  ctx.drawImage(el.adminVideo, 0, 0, vw, vh);
  const fotoBase64 = el.adminCanvas.toDataURL("image/jpeg", 0.8);

  if (el.btnAdminDaftarFace) el.btnAdminDaftarFace.disabled = true;
  setAdminFaceFeedback("Menyimpan foto & metadata wajah ke Drive/Sheets...", false);

  try {
    const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        aksi: "upload_face",
        adminId: state.user.id,
        idKaryawan: targetId,
        imageBase64: fotoBase64
      })
    }).then(r => r.json());

    if (!res || res.status !== "ok") {
      throw new Error((res && res.message) || "Gagal menyimpan wajah.");
    }

    localStorage.setItem(`zura_face_${targetId}`, JSON.stringify(rataRataVektor(samples)));
    await sinkronkanKonfigurasiDanKaryawan();

    if (state.user && state.user.id === targetId) {
      state.face.enrolled = true;
      state.face.verified = true;
      state.face.score = 1;
      state.face.statusText = (res.data && res.data.statusFace) || "Terdaftar";
      renderFaceStatus();
    }

    setAdminFaceFeedback(`Berhasil: Data wajah ${targetId} tersimpan.`, false);
  } catch (err) {
    setAdminFaceFeedback(err.message || "Gagal menyimpan data wajah.", true);
  } finally {
    if (el.btnAdminDaftarFace) el.btnAdminDaftarFace.disabled = false;
  }
}

function verifikasiWajah() {
  if (!state.user) return;
  sinkronkanStatusFaceUser_(state.user);
  if (!state.face.enrolled) {
    return setAbsenFeedback("Wajah belum terdaftar. Silakan hubungi Admin untuk pendaftaran wajah.", true);
  }

  const raw = localStorage.getItem(`zura_face_${state.user.id}`);
  if (!raw) {
    return setAbsenFeedback("Template wajah belum ada di perangkat ini. Minta Admin mendaftarkan ulang di perangkat ini.", true);
  }

  const res = ekstrakFiturWajahAkurat();
  if (!res.ok) return setAbsenFeedback(res.alasan, true);

  const dist = jarakEuclidean(res.vector, JSON.parse(raw));
  const sim = Math.max(0, Math.min(1, 1 - dist / 1.2));
  state.face.verified = dist <= FACE_RULES.MAX_EUCLIDEAN_DIST && sim >= CONFIG.MIN_FACE_SIMILARITY;
  state.face.score = sim;
  renderFaceStatus();
  setAbsenFeedback(
    state.face.verified ? `Face ID cocok (${Math.round(sim * 100)}%).` : `Face ID belum cocok (${Math.round(sim * 100)}%).`,
    !state.face.verified
  );
}

async function kirimAbsensi(jenis) {
  if (!state.user) return;
  sinkronkanStatusFaceUser_(state.user);

  if (!isAdminUser()) {
    if (!state.face.enrolled) {
      setAbsenFeedback("Data wajah Anda belum terdaftar di Admin. Absensi ditolak.", true);
      return;
    }
    if (!state.face.verified) {
      setAbsenFeedback("Verifikasi Face ID terlebih dahulu sebelum absen.", true);
      return;
    }
  }

  const payload = {
    idKaryawan: state.user.id,
    nama: state.user.nama,
    jenis,
    lat: state.gps.lat,
    lon: state.gps.lon,
    keterangan: el.absenKeterangan ? el.absenKeterangan.value.trim() : "",
    waktu: new Date().toISOString()
  };

  setAbsenFeedback("Mengirim absensi ke Google Sheets...", false);
  el.btnAbsenList.forEach(b => (b.disabled = true));

  try {
    const res = await apiJsonp({ mode: "absen", payload: JSON.stringify(payload) });
    if (!res || res.status !== "ok") {
      throw new Error((res && res.message) || "Gagal mencatat absensi.");
    }
    if (el.absen