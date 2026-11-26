import { courses, cupName, karts, placePoints, raceTune, tuneFor, type KartSpec } from "./config";
import { Menu, type MenuItem } from "./menu";
import { aiDrive, createRace, lapOf, racerNames, standings, stepRace, type Drive, type Race } from "./race";
import { View } from "./view";

const view = new View();
document.body.prepend(view.renderer.domElement);

const hud = document.getElementById("hud")!;
const menu = new Menu(document.getElementById("menu")!);
const placeEl = document.getElementById("place")!;
const lapEl = document.getElementById("lap")!;
const speedEl = document.getElementById("speed")!;
const itemEl = document.getElementById("item")!;
const courseEl = document.getElementById("course")!;
const driftBar = document.querySelector("#drift span") as HTMLElement;
const banner = document.getElementById("banner")!;
const map = document.getElementById("map") as HTMLCanvasElement;
const mapCtx = map.getContext("2d")!;

const keys = new Set<string>();
const touch = { left: false, right: false, gas: false, brake: false, drift: false, item: false };
let useLatch = false;

type Mode = "gp" | "tt";
type Phase = "menu" | "countdown" | "race" | "pause" | "results";

let mode: Mode = "gp";
let kartId = karts[0].id;
let courseIndex = 0;
let points = new Map<string, number>();
let phase: Phase = "menu";
let race: Race = createRace(courses[0], kartId);
let preview = race;
let previewCourse = 0;
let countLeft = 0;
let countAcc = 0;
let finishWait = 0;
let awarded = false;
let snapCam = false;
let acc = 0;
let last = performance.now();
const step = 1 / 60;

function playerDrive(): Drive {
  const gas = keys.has("arrowup") || keys.has("w") || touch.gas;
  const brake = keys.has("arrowdown") || keys.has("s") || touch.brake;
  const left = keys.has("arrowleft") || keys.has("a") || touch.left;
  const right = keys.has("arrowright") || keys.has("d") || touch.right;
  const drift = keys.has("shift") || keys.has(" ") || touch.drift;
  const useDown = keys.has("e") || keys.has("f") || touch.item;
  const use = useDown && !useLatch;
  useLatch = useDown;
  // Positive steer is CCW. With the camera behind the kart, screen-right is the other way.
  const steer = (left ? 1 : 0) - (right ? 1 : 0);
  return { throttle: gas ? 1 : brake ? -1 : 0, steer, drift, use };
}

function bindTouch() {
  (Object.keys(touch) as (keyof typeof touch)[]).forEach((id) => {
    const button = document.getElementById(id);
    if (!button) return;
    const set = (down: boolean) => { touch[id] = down; };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      set(true);
    });
    const release = (event: PointerEvent) => {
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
      set(false);
    };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
  });
}

addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "arrowup" || key === "arrowdown" || key === "arrowleft" || key === "arrowright" || key === " ") {
    event.preventDefault();
  }
  if (menu.visible) {
    if (event.repeat) return;
    if (key === "arrowup" || key === "w") menu.move(-1);
    else if (key === "arrowdown" || key === "s") menu.move(1);
    else if (key === "enter") menu.confirm();
    else if (key === "escape") menu.back();
    return;
  }
  if (key === "escape" && !event.repeat) openPause();
  else keys.add(key);
});
addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));

let audio: AudioContext | null = null;
function beep(freq: number, duration: number) {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(audio.destination);
    const t = audio.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.04, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.start(t);
    osc.stop(t + duration);
  } catch {
    /* the menu click is the gesture; ignore if audio is still blocked */
  }
}

function clock(time: number) {
  const mins = Math.floor(time / 60);
  const secs = Math.floor(time % 60);
  const ms = Math.floor((time % 1) * 1000);
  return `${mins}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function freshPreview() {
  preview = createRace(courses[previewCourse % courses.length], kartId);
  preview.started = true;
  previewCourse += 1;
  view.mount(preview);
}

function openTitle() {
  phase = "menu";
  hud.hidden = true;
  banner.textContent = "";
  freshPreview();
  menu.show("시작", [
    { label: "시작", note: "그랑프리나 타임 트라이얼을 고릅니다.", act: openModes },
    { label: "조작", note: "키보드와 화면 버튼.", act: () => openControls(openTitle) },
  ], null);
}

function openModes() {
  menu.show("모드", [
    {
      label: "그랑프리",
      note: `${cupName}. ${courses.map((course) => course.name).join(" → ")}. 3랩, 상대 다섯.`,
      fill: (host) => note(host, "순위 점수는 10, 8, 6, 4, 3, 1입니다. 두 코스를 이어서 달립니다."),
      act: () => { mode = "gp"; openKarts(); },
    },
    {
      label: "타임 트라이얼",
      note: "혼자 기록을 잽니다. 상자는 나오지 않습니다.",
      act: () => { mode = "tt"; openCourses(openModes); },
    },
    { label: "조작", note: "키보드와 화면 버튼.", act: () => openControls(openModes) },
  ], openTitle);
}

function openCourses(back: () => void) {
  menu.show("코스", courses.map((course, index) => ({
    label: course.name,
    note: `${course.note} ${course.laps}랩.`,
    act: () => { courseIndex = index; openKarts(); },
  })), back);
}

function openKarts() {
  const selected = Math.max(0, karts.findIndex((kart) => kart.id === kartId));
  menu.show("카트", karts.map((kart) => ({
    label: kart.name,
    note: kart.note,
    fill: (host) => bars(host, kart),
    act: () => {
      kartId = kart.id;
      if (mode === "gp") {
        points = new Map(racerNames.map((name) => [name, 0]));
        courseIndex = 0;
      }
      startCourse(courses[courseIndex]);
    },
  })), mode === "gp" ? openModes : () => openCourses(openModes), selected);
}

function openControls(back: () => void) {
  menu.show("조작", [{
    label: "돌아가기",
    note: "가속은 위, 브레이크는 아래, 조향은 좌우입니다.",
    fill: (host) => {
      const list = document.createElement("ul");
      list.className = "keys";
      for (const line of [
        "↑ ↓ ← → 또는 WASD",
        "Shift 또는 Space로 드리프트",
        "E 또는 F로 아이템",
        "Esc로 일시정지",
        "드리프트를 유지했다가 놓으면 가속합니다.",
        "노란 상자는 가속 또는 오일입니다. 오일을 밟으면 느려집니다.",
      ]) {
        const row = document.createElement("li");
        row.textContent = line;
        list.append(row);
      }
      host.append(list);
    },
    act: back,
  }], back);
}

function startCourse(course: (typeof courses)[number]) {
  race = createRace(course, kartId, mode === "tt");
  view.mount(race);
  phase = "countdown";
  countLeft = raceTune.countdown;
  countAcc = 0;
  finishWait = 0;
  awarded = false;
  snapCam = true;
  useLatch = false;
  keys.clear();
  menu.hide();
  hud.hidden = false;
  courseEl.textContent = course.name;
  banner.textContent = String(countLeft);
  beep(660, 0.12);
}

function openPause() {
  if (phase !== "countdown" && phase !== "race") return;
  const resume = phase;
  phase = "pause";
  menu.show("일시정지", [
    { label: "이어하기", note: "달리기를 계속합니다.", act: () => resumeRace(resume) },
    { label: "다시", note: "이 코스를 다시 시작합니다.", act: () => startCourse(race.course) },
    { label: "메뉴", note: "시작 화면으로 돌아갑니다.", act: openTitle },
  ], () => resumeRace(resume));
}

function resumeRace(resume: Phase) {
  menu.hide();
  phase = resume;
  keys.clear();
  useLatch = false;
  hud.hidden = false;
}

function openResults() {
  phase = "results";
  hud.hidden = true;
  banner.textContent = "";
  if (mode === "gp" && !awarded) {
    standings(race).forEach((racer, index) => {
      points.set(racer.name, (points.get(racer.name) ?? 0) + (placePoints[index] ?? 0));
    });
    awarded = true;
  }
  const lastCupRace = mode === "gp" && courseIndex >= courses.length - 1;
  const items: MenuItem[] = [];
  if (mode === "gp" && !lastCupRace) {
    items.push({
      label: "다음 코스",
      note: courses[courseIndex + 1].name,
      fill: fillStandings,
      act: () => { courseIndex += 1; startCourse(courses[courseIndex]); },
    });
  }
  if (lastCupRace) {
    items.push({
      label: "한 번 더",
      note: `${cupName}을 처음부터 다시 달립니다.`,
      fill: fillStandings,
      act: () => {
        points = new Map(racerNames.map((name) => [name, 0]));
        courseIndex = 0;
        startCourse(courses[0]);
      },
    });
  }
  if (mode === "tt") {
    items.push({ label: "다시", note: "같은 코스, 같은 카트입니다.", fill: fillStandings, act: () => startCourse(race.course) });
    items.push({ label: "다른 코스", note: "코스를 다시 고릅니다.", fill: fillStandings, act: () => openCourses(openResults) });
  }
  items.push({ label: "메뉴", note: "시작 화면으로 돌아갑니다.", fill: fillStandings, act: openTitle });
  menu.show(lastCupRace ? "컵 순위" : "결과", items, null);
}

function fillStandings(host: HTMLElement) {
  host.append(orderList(standings(race).map((racer) => ({
    name: racer.name,
    extra: racer.finished > 0 ? clock(racer.finished) : "주행",
    me: racer.player,
  }))));
  if (mode !== "gp") return;
  const heading = document.createElement("h3");
  heading.textContent = cupName;
  const ranked = [...points.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
  host.append(heading, orderList(ranked.map(([name, score]) => ({ name, extra: `${score}점`, me: name === "나" }))));
}

function orderList(rows: { name: string; extra: string; me: boolean }[]) {
  const list = document.createElement("ol");
  list.className = "results";
  for (const row of rows) {
    const item = document.createElement("li");
    item.textContent = `${row.name}  ${row.extra}`;
    if (row.me) item.classList.add("me");
    list.append(item);
  }
  return list;
}

function note(host: HTMLElement, text: string) {
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  host.append(paragraph);
}

function bars(host: HTMLElement, spec: KartSpec) {
  const wrap = document.createElement("div");
  wrap.className = "bars";
  for (const [label, value] of [["속도", spec.speed], ["가속", spec.accel], ["핸들", spec.handle]] as const) {
    const row = document.createElement("label");
    row.append(document.createTextNode(label));
    const meter = document.createElement("i");
    const fill = document.createElement("b");
    fill.style.width = `${Math.round(value * 100)}%`;
    meter.append(fill);
    row.append(meter);
    wrap.append(row);
  }
  host.append(wrap);
}

function paintHud() {
  const player = race.racers[0];
  const rank = standings(race).indexOf(player) + 1;
  placeEl.innerHTML = `${rank}<small> / ${race.racers.length}</small>`;
  lapEl.textContent = `랩 ${lapOf(race, player)} / ${race.course.laps}`;
  speedEl.textContent = String(Math.round(Math.hypot(player.vx, player.vz)));
  itemEl.textContent = player.item === "boost" ? "가속" : player.item === "oil" ? "오일" : "아이템 없음";
  const tune = tuneFor(player.spec);
  driftBar.style.width = `${Math.min(1, player.drift / tune.driftSuper) * 100}%`;
  driftBar.classList.toggle("hot", player.drift >= tune.driftMini);
  drawMap();
}

function drawMap() {
  const width = map.width;
  const height = map.height;
  const samples = race.track.samples;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.x);
    maxX = Math.max(maxX, sample.x);
    minZ = Math.min(minZ, sample.z);
    maxZ = Math.max(maxZ, sample.z);
  }
  const spanX = maxX - minX || 1;
  const spanZ = maxZ - minZ || 1;
  const scale = Math.min((width - 28) / spanX, (height - 28) / spanZ);
  const ox = (width - spanX * scale) / 2;
  const oz = (height - spanZ * scale) / 2;
  const px = (x: number) => ox + (x - minX) * scale;
  const pz = (z: number) => oz + (z - minZ) * scale;
  mapCtx.clearRect(0, 0, width, height);
  mapCtx.fillStyle = "rgba(8, 12, 18, 0.55)";
  mapCtx.fillRect(0, 0, width, height);
  mapCtx.beginPath();
  samples.forEach((sample, index) => {
    const x = px(sample.x);
    const y = pz(sample.z);
    if (index === 0) mapCtx.moveTo(x, y);
    else mapCtx.lineTo(x, y);
  });
  mapCtx.closePath();
  mapCtx.strokeStyle = "#f4f1ea";
  mapCtx.lineWidth = 7;
  mapCtx.stroke();
  mapCtx.strokeStyle = "#3c4454";
  mapCtx.lineWidth = 4;
  mapCtx.stroke();
  for (const racer of race.racers) {
    mapCtx.fillStyle = racer.player ? "#ffd400" : "#f5f7fb";
    mapCtx.beginPath();
    mapCtx.arc(px(racer.x), pz(racer.z), racer.player ? 4.5 : 3, 0, Math.PI * 2);
    mapCtx.fill();
  }
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += dt;
  let guard = 0;
  while (acc >= step && guard < 5) {
    acc -= step;
    guard += 1;
    if (phase === "menu") {
      stepRace(preview, (racer) => aiDrive(preview, racer), step);
      if (preview.racers.every((racer) => racer.finished > 0)) freshPreview();
    } else if (phase === "countdown") {
      countAcc += step;
      if (countAcc >= 1) {
        countAcc -= 1;
        countLeft -= 1;
        if (countLeft > 0) {
          banner.textContent = String(countLeft);
          beep(660, 0.12);
        } else {
          race.started = true;
          phase = "race";
          banner.textContent = "출발";
          beep(880, 0.2);
        }
      }
    } else if (phase === "race") {
      stepRace(race, (racer) => (racer.player ? playerDrive() : aiDrive(race, racer)), step);
      const player = race.racers[0];
      if (player.finished > 0) {
        finishWait += step;
        banner.textContent = "완주";
      } else if (race.time > 0.8) banner.textContent = "";
      const settled = player.finished > 0 && (finishWait > 3.2 || race.racers.every((racer) => racer.finished > 0));
      if (settled) openResults();
    }
  }
  if (phase === "menu") {
    view.orbit(preview, now / 1000);
    view.sync(preview, dt);
  } else {
    view.follow(race.racers[0], snapCam);
    snapCam = false;
    view.sync(race, phase === "pause" || phase === "results" ? 0 : dt);
    if (phase !== "results") paintHud();
  }
  view.render();
  requestAnimationFrame(frame);
}

bindTouch();
openTitle();
requestAnimationFrame(frame);
