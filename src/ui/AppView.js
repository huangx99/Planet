function formatSigned(value, unit = "") {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value}${unit}`;
}

function planetTagClass(kind) {
  if (kind.includes("giant")) {
    return "tag-giant";
  }

  if (kind === "temperate" || kind === "oceanic") {
    return "tag-habitable";
  }

  if (kind === "inferno" || kind === "scorched") {
    return "tag-hot";
  }

  return "tag-cold";
}

function yesNo(value, yesLabel = "有", noLabel = "无") {
  return value ? yesLabel : noLabel;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function helpTerm(label, tooltip) {
  return `<span class="help-term" tabindex="0" data-tooltip="${escapeHtml(tooltip)}">${label}<span class="help-dot">?</span></span>`;
}

export class AppView {
  constructor(rootElement) {
    this.rootElement = rootElement;
    this.rootElement.innerHTML = this.template();
    this.tooltipElement = document.createElement("div");
    this.tooltipElement.className = "app-tooltip";
    document.body.appendChild(this.tooltipElement);

    this.seedInput = this.rootElement.querySelector("#seed-input");
    this.applyButton = this.rootElement.querySelector("#apply-seed");
    this.randomButton = this.rootElement.querySelector("#random-seed");
    this.viewportElement = this.rootElement.querySelector("#viewport");
    this.systemCard = this.rootElement.querySelector("#system-card");
    this.planetCard = this.rootElement.querySelector("#planet-card");
    this.systemName = this.rootElement.querySelector("#system-name");
    this.systemMode = this.rootElement.querySelector("#system-mode");
    this.systemMeta = this.rootElement.querySelector("#system-meta");
    this.planetList = this.rootElement.querySelector("#planet-list");
    this.planetSummary = this.rootElement.querySelector("#planet-summary");
    this.planetFactors = this.rootElement.querySelector("#planet-factors");
    this.planetStats = this.rootElement.querySelector("#planet-stats");
  }

  template() {
    return `
      <main class="shell">
        <section class="panel control-deck">
          <div class="panel-noise"></div>

          <header class="hero">
            <p class="eyebrow">STARFORGE // COMMAND DECK</p>
            <div class="hero-title">
              <span class="hero-line"></span>
              <div>
                <h1>星球意志终端</h1>
                <p class="intro">
                  输入种子，接管一套恒星系统，随机降生在其中一颗行星。左侧是控制台，右侧是观测屏与轨道沙盘。
                </p>
              </div>
            </div>
          </header>

          <section class="console-block seed-block">
            <div class="section-head">
              <p class="subtle">种子控制</p>
              <span class="subtle">0 = 太阳系档案</span>
            </div>

            <label class="field">
              <span>星系种子</span>
              <div class="field-row">
                <input id="seed-input" type="text" value="0" maxlength="64" />
                <button id="apply-seed" type="button">载入星系</button>
              </div>
              <small class="hint">任意字符串将生成随机单恒星星系，并随机指定玩家母星。</small>
            </label>

            <button id="random-seed" class="secondary" type="button">抽取新种子</button>
          </section>

          <section class="mode-stack">
            <section id="system-card" class="system-card mode-card">
              <div class="system-head">
                <div>
                  <p class="subtle">系统全览</p>
                  <h2 id="system-name">-</h2>
                </div>
                <span id="system-mode" class="pill">-</span>
              </div>
              <dl id="system-meta" class="meta-grid"></dl>
            </section>

            <section id="planet-card" class="planet-card mode-card">
              <div class="section-head">
                <p class="subtle">目标星球</p>
                <span class="subtle">单星沉浸视角</span>
              </div>
              <p id="planet-summary" class="planet-summary">-</p>
              <div id="planet-factors" class="factor-list"></div>
              <dl id="planet-stats" class="stats"></dl>
            </section>
          </section>

          <section class="planet-pool console-block">
            <div class="section-head">
              <p class="subtle">轨道列表</p>
              <span class="subtle">点击切换观察目标</span>
            </div>
            <div id="planet-list" class="planet-list"></div>
          </section>
        </section>

        <section class="viewport-wrap">
          <div class="viewport-frame"></div>
          <div class="viewport-copy">
            <span>左键拖拽 / 旋转视角</span>
            <span>滚轮 / 缩放镜头</span>
            <span>点击标牌 / 切换行星</span>
            <span>系统全览 / 单星沉浸</span>
          </div>
          <div class="viewport-corners">
            <span></span><span></span><span></span><span></span>
          </div>
          <div id="viewport" class="viewport"></div>
          <div class="viewport-status">
            <span>ORBITS ONLINE</span>
            <span>RINGS ONLINE</span>
            <span>SATELLITES ONLINE</span>
          </div>
        </section>
      </main>
    `;
  }

  bindEvents({ onSubmitSeed, onRandomSeed, onSelectMode, onSelectPlanet }) {
    this.applyButton.addEventListener("click", () => onSubmitSeed(this.seedInput.value));
    this.randomButton.addEventListener("click", () => onRandomSeed());
    this.seedInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        onSubmitSeed(this.seedInput.value);
      }
    });

    this.systemCard.addEventListener("click", () => onSelectMode("system"));
    this.planetCard.addEventListener("click", () => onSelectMode("planet"));
    this.planetList.addEventListener("click", (event) => {
      const item = event.target.closest("[data-planet-index]");
      if (!item) {
        return;
      }

      onSelectPlanet(Number(item.dataset.planetIndex));
    });

    const showTooltip = (target, clientX, clientY) => {
      const tooltip = target?.dataset?.tooltip;
      if (!tooltip) {
        return;
      }
      this.tooltipElement.textContent = tooltip;
      this.tooltipElement.classList.add("is-visible");
      this.positionTooltip(clientX, clientY);
    };

    this.rootElement.addEventListener("mousemove", (event) => {
      const target = event.target.closest("[data-tooltip]");
      if (!target) {
        this.hideTooltip();
        return;
      }
      showTooltip(target, event.clientX, event.clientY);
    });

    this.rootElement.addEventListener("mouseleave", () => this.hideTooltip());
    this.rootElement.addEventListener("focusin", (event) => {
      const target = event.target.closest("[data-tooltip]");
      if (!target) {
        return;
      }
      const rect = target.getBoundingClientRect();
      showTooltip(target, rect.left + rect.width / 2, rect.top);
    });
    this.rootElement.addEventListener("focusout", () => this.hideTooltip());
  }

  positionTooltip(clientX, clientY) {
    const offsetX = 16;
    const offsetY = 18;
    this.tooltipElement.style.left = `${clientX + offsetX}px`;
    this.tooltipElement.style.top = `${clientY + offsetY}px`;

    const rect = this.tooltipElement.getBoundingClientRect();
    if (rect.right > window.innerWidth - 12) {
      this.tooltipElement.style.left = `${Math.max(12, window.innerWidth - rect.width - 12)}px`;
    }
    if (rect.bottom > window.innerHeight - 12) {
      this.tooltipElement.style.top = `${Math.max(12, clientY - rect.height - 14)}px`;
    }
  }

  hideTooltip() {
    this.tooltipElement.classList.remove("is-visible");
  }

  getViewportElement() {
    return this.viewportElement;
  }

  setSeedValue(seed) {
    this.seedInput.value = seed;
  }

  syncViewportHeight() {
    if (this.viewportElement.querySelector("canvas")) {
      this.viewportElement.style.minHeight = "";
    }
  }

  setViewMode(mode, theme) {
    this.rootElement.dataset.mode = mode;
    if (!theme) {
      return;
    }

    document.documentElement.style.setProperty("--planet-bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--planet-bg-bottom", theme.backgroundBottom);
  }

  renderSystem(system, mode, selectedPlanetIndex) {
    this.systemName.textContent = system.name;
    this.systemMode.textContent = system.mode === "solar" ? "太阳系模板" : "随机星系";
    this.systemCard.classList.toggle("is-focus", mode === "system");
    this.planetCard.classList.toggle("is-focus", mode === "planet");

    this.systemMeta.innerHTML = `
      <div>
        <dt>恒星</dt>
        <dd>${system.star.typeLabel}</dd>
      </div>
      <div>
        <dt>${helpTerm("光度", "L☉ 表示以太阳光度为 1 的恒星亮度单位。光度越高，宜居带通常越外移，近距离行星更容易过热。")}</dt>
        <dd>${system.star.luminosity} ${helpTerm("L☉", "太阳光度单位。1 L☉ = 太阳当前输出亮度。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("宜居带", "理论上更容易维持液态水的轨道范围。处在带内不一定宜居，但生命潜力通常更高。")}</dt>
        <dd>${system.star.habitableZone.inner} - ${system.star.habitableZone.outer} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。轨道距离越大，恒星辐照通常越弱。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("冰线", "星系中挥发物更容易凝结成冰的距离。冰线外的行星更容易积累水冰与气体。")}</dt>
        <dd>${system.frostLineAU} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("恒星年龄", "Gyr 表示十亿年。恒星越年轻通常活动越剧烈，辐射和磁暴更容易破坏大气稳定。")}</dt>
        <dd>${system.star.ageGyr} ${helpTerm("Gyr", "十亿年单位。1 Gyr = 10 亿年。")}</dd>
      </div>
      <div>
        <dt>${helpTerm("行星数", "当前星系内可观测的主要行星数量。更多行星会带来更复杂的引力结构和环境影响。")}</dt>
        <dd>${system.planets.length}</dd>
      </div>
      <div>
        <dt>${helpTerm("玩家母星", "本局玩家的起始星球。现在总览里会用名称牌高亮，而不是外圈光环。")}</dt>
        <dd>${system.occupiedPlanetName}</dd>
      </div>
    `;

    this.planetList.innerHTML = system.planets
      .map(
        (planet, index) => `
          <article
            class="planet-chip ${planetTagClass(planet.kind)} ${index === system.occupiedPlanetIndex ? "is-home" : ""} ${index === selectedPlanetIndex ? "is-selected" : ""}"
            data-planet-index="${index}"
          >
            <strong>${planet.name}</strong>
            <span>${planet.orbitAU} AU</span>
            <span>${planet.moonCount} 卫星 · ${yesNo(planet.ring, "有星环", "无星环")}</span>
            <span>${index === system.occupiedPlanetIndex ? "玩家母星" : "点击观察"}</span>
          </article>
        `,
      )
      .join("");
  }

  renderPlanet(system, planet, isOccupiedPlanet) {
    const env = planet.environment;

    this.planetSummary.textContent = isOccupiedPlanet
      ? `玩家本局出生在 ${planet.name}。它是一颗 ${planet.typeLabel}，当前呈现 ${planet.visuals.descriptor}。虽然你只会落在这一颗星球上，但它的环境仍然受整套 ${system.name} 引力结构支配。`
      : `当前正在观察 ${planet.name}。它是一颗 ${planet.typeLabel}，当前呈现 ${planet.visuals.descriptor}。你不能在这里开局，但它仍然完整参与 ${system.name} 的轨道与引力系统。`;

    this.planetFactors.innerHTML = `
      <span class="factor">${helpTerm(`恒星辐照 ${env.stellarFlux}x`, "相对地球所受恒星能量的倍数。越高越热，越低越冷，也会影响液态水和气候。")}</span>
      <span class="factor">${helpTerm(`巨行星影响 ${env.giantInfluence}/10`, "附近巨行星对该星球轨道与环境的综合扰动。高时可能增加潮汐与轨道压力，也可能提供外侧屏障。")}</span>
      <span class="factor">${helpTerm(`轨道稳定 ${env.orbitalStability}/10`, "轨道越稳定，长期气候越容易维持。稳定度低会削弱生命潜力。")}</span>
      <span class="factor">${helpTerm(`潮汐加热 ${env.tidalHeating}/10`, "由偏心轨道和邻近天体拉扯带来的内部加热。适量可提升地质活动，过高会带来环境极端化。")}</span>
      <span class="factor">${helpTerm(`轰击风险 ${env.bombardmentRisk}/10`, "遭遇碎片、彗星或小天体撞击的风险。高风险会破坏大气与生态稳定。")}</span>
      <span class="factor">${planet.moonCount} 颗卫星</span>
      <span class="factor">${yesNo(planet.ring, "存在星环", "无星环")}</span>
      <span class="factor">${env.lifeLabel}</span>
    `;

    this.planetStats.innerHTML = `
      <div><dt>气候带</dt><dd>${env.climateLabel}</dd></div>
      <div><dt>${helpTerm("轨道距离", "行星与恒星的平均距离。距离越远通常越冷，但也会和恒星光度一起决定实际环境。")}</dt><dd>${planet.orbitAU} ${helpTerm("AU", "天文单位。1 AU 约等于地球到太阳的平均距离。")}</dd></div>
      <div><dt>${helpTerm("表观温度", "综合温室效应、潮汐加热和轨道条件后的估算温度。它更接近你在地表会遇到的整体环境。")}</dt><dd>${formatSigned(env.temperatureC, "°C")}</dd></div>
      <div><dt>${helpTerm("平衡温度", "只考虑恒星辐照和反照率、不考虑温室效应时的理论温度。可以用来判断大气的增温作用。")}</dt><dd>${formatSigned(env.equilibriumTempC, "°C")}</dd></div>
      <div><dt>${helpTerm("水量", "0 到 10 的环境评分，不是绝对海洋体积。数值越高，越容易形成海洋、冰层或稳定水循环。")}</dt><dd>${env.water} / 10</dd></div>
      <div><dt>${helpTerm("大气", "0 到 10 的大气保留与循环评分。更高通常意味着更强的温室、气候缓冲和云层。")}</dt><dd>${env.atmosphere} / 10</dd></div>
      <div><dt>${helpTerm("地质活性", "0 到 10 的内部活跃度评分。高地质活性会影响火山、板块活动和长期碳循环。")}</dt><dd>${env.geology} / 10</dd></div>
      <div><dt>${helpTerm("磁场稳定", "0 到 10 的磁场保护评分。磁场越稳，越能抵御恒星风剥离大气和表面辐射。")}</dt><dd>${env.magneticField} / 10</dd></div>
      <div><dt>${helpTerm("生命潜力", "0 到 10 的综合生命窗口评分，受温度、水、大气、磁场和轨道稳定共同影响。")}</dt><dd>${env.lifePotential} / 10</dd></div>
      <div><dt>${helpTerm("重力", "以地球重力 g 为基准。重力越高越利于保住大气，但也会改变生物体型与环境压力。")}</dt><dd>${env.gravityEarth} ${helpTerm("g", "地球表面重力加速度单位。1 g 约等于地球标准重力。")}</dd></div>
      <div><dt>卫星数量</dt><dd>${planet.moonCount}</dd></div>
      <div><dt>星环</dt><dd>${yesNo(planet.ring, "存在", "无")}</dd></div>
      <div><dt>${helpTerm("公转周期", "绕恒星一周所需时间。周期越长，季节与长期气候节律也会更慢。")}</dt><dd>${planet.orbitalPeriodYears} 年</dd></div>
      <div><dt>${helpTerm("轨道偏心率", "轨道椭圆程度。越接近 0 越圆，越高代表远日点与近日点温差更明显。")}</dt><dd>${planet.eccentricity}</dd></div>
    `;
  }

  applyTheme(theme) {
    document.documentElement.style.setProperty("--bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--bg-bottom", theme.backgroundBottom);
    document.documentElement.style.setProperty("--accent", theme.accent);
    document.documentElement.style.setProperty("--panel-line", "color-mix(in srgb, var(--accent) 28%, transparent)");
    document.documentElement.style.setProperty("--planet-bg-top", theme.backgroundTop);
    document.documentElement.style.setProperty("--planet-bg-bottom", theme.backgroundBottom);
  }

  showRendererFallback() {
    this.viewportElement.innerHTML = `
      <div class="fallback">
        <strong>当前环境无法初始化 WebGL。</strong>
        <span>系统和行星公式仍然正常运行，换到支持 WebGL 的浏览器后会显示整套 3D 星系、行星、卫星与星环。</span>
      </div>
    `;
  }
}
