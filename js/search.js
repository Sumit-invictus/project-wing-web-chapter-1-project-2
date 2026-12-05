/**
 * KIIT SOCIETYDEX — SEARCH, FILTER & SORT ENGINE (search.js)
 * Owner: @SatyamCodes7 (Issue #7)
 *
 * Responsibilities:
 * - Real-time search by name, Dex number (#001 / 001 / #1), domain/type, or description keywords
 * - 150ms debounce on #searchInput for smooth, lag-free filtering
 * - Domain chip filtering (All, Tech, Robotics, AI/ML, etc.) & sorting (Dex # / Name)
 * - Calls renderSocieties(filteredList) dynamically (with safe fallback if app.js isn't merged yet)
 */

(function () {
  "use strict";

  // Current filter state
  const searchState = {
    query: "",
    domain: "All",
    sortBy: "dex-asc",
  };

  /**
   * Debounce helper: waits `delay` ms after the last keystroke before running `fn`.
   */
  function debounce(fn, delay = 150) {
    let timerId = null;
    return function (...args) {
      clearTimeout(timerId);
      timerId = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  /**
   * Returns the master society list (supports global SOCIETY_DATA or window.SOCIETY_DATA).
   */
  function getAllSocieties() {
    if (typeof SOCIETY_DATA !== "undefined" && Array.isArray(SOCIETY_DATA)) {
      return SOCIETY_DATA;
    }
    if (Array.isArray(window.SOCIETY_DATA)) {
      return window.SOCIETY_DATA;
    }
    return [];
  }

  /**
   * Checks if a single society matches the user's search query.
   * Matches against: Name, Dex Number (#001, 001, #1, 1), Domain, Types, Description, and Keywords.
   */
  function matchesQuery(society, rawQuery) {
    const query = rawQuery.trim().toLowerCase();
    if (!query) return true;

    const cleanQuery = query.replace(/^#/, ""); // Turns "#003" or "#3" into "003" or "3"

    // 1. Society Name (case-insensitive substring match)
    const nameMatch = (society.name || "").toLowerCase().includes(query);

    // 2. Dex Number (handles "001", "#001", "1", "#1", "003", etc.)
    const dexStr = String(society.dexNumber || "").toLowerCase();
    const idStr = String(society.id || "").toLowerCase();
    const numericId = parseInt(idStr.replace(/^#/, ""), 10);
    const numericQuery = /^\d+$/.test(cleanQuery) ? parseInt(cleanQuery, 10) : NaN;

    const dexMatch =
      dexStr.includes(query) ||
      dexStr.includes(cleanQuery) ||
      idStr.includes(cleanQuery) ||
      (!Number.isNaN(numericId) && !Number.isNaN(numericQuery) && numericId === numericQuery);

    // 3. Domain & Types / Categories (e.g., "coding", "tech", "robotics")
    const domainMatch = (society.domain || "").toLowerCase().includes(query);
    const typesMatch = Array.isArray(society.types)
      ? society.types.some((type) => String(type).toLowerCase().includes(query))
      : false;

    // 4. Description & Keywords (events, achievements, coordinator)
    const descMatch = (society.description || "").toLowerCase().includes(query);
    const eventsMatch = Array.isArray(society.events)
      ? society.events.some((ev) => String(ev).toLowerCase().includes(query))
      : false;
    const achievementsMatch = Array.isArray(society.achievements)
      ? society.achievements.some((ach) => String(ach).toLowerCase().includes(query))
      : false;

    return (
      nameMatch ||
      dexMatch ||
      domainMatch ||
      typesMatch ||
      descMatch ||
      eventsMatch ||
      achievementsMatch
    );
  }

  /**
   * Checks if a society matches the selected domain filter chip.
   */
  function matchesDomain(society, selectedDomain) {
    if (!selectedDomain || selectedDomain === "All") return true;
    const target = selectedDomain.toLowerCase();

    const domainMatches = (society.domain || "").toLowerCase() === target;
    const typesMatch = Array.isArray(society.types)
      ? society.types.some((t) => String(t).toLowerCase() === target)
      : false;

    return domainMatches || typesMatch;
  }

  /**
   * Filters and sorts the society list based on current searchState.
   */
  function filterSocieties(societies = getAllSocieties()) {
    const filtered = societies.filter(
      (society) =>
        matchesQuery(society, searchState.query) &&
        matchesDomain(society, searchState.domain)
    );

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      const idA = parseInt(String(a.id || "0").replace(/^#/, ""), 10) || 0;
      const idB = parseInt(String(b.id || "0").replace(/^#/, ""), 10) || 0;
      const nameA = (a.name || "").toLowerCase();
      const nameB = (b.name || "").toLowerCase();

      switch (searchState.sortBy) {
        case "dex-desc":
          return idB - idA;
        case "name-asc":
          return nameA.localeCompare(nameB);
        case "name-desc":
          return nameB.localeCompare(nameA);
        case "dex-asc":
        default:
          return idA - idB;
      }
    });

    return sorted;
  }

  /**
   * Fallback card renderer used ONLY if app.js hasn't defined window.renderSocieties yet.
   */
  function fallbackRenderSocieties(list) {
    const grid = document.getElementById("society-grid");
    if (!grid) return;

    if (!list.length) {
      grid.innerHTML = `<p class="no-results">No societies found matching "${searchState.query || searchState.domain}".</p>`;
      return;
    }

    grid.innerHTML = list
      .map((society) => {
        const typesHtml = Array.isArray(society.types)
          ? society.types.map((t) => `<span class="type-badge">${t}</span>`).join(" ")
          : "";
        return `
          <article class="society-card" data-id="${society.id || ""}">
            <div class="card-header">
              <span class="dex-number">${society.dexNumber || `#${society.id || ""}`}</span>
              <span class="society-emoji">${society.logoEmoji || "🏛️"}</span>
            </div>
            <h3 class="society-name">${society.name || "Unnamed Society"}</h3>
            <div class="society-types">${typesHtml}</div>
            <p class="society-domain"><strong>Domain:</strong> ${society.domain || "General"}</p>
            <p class="society-description">${society.description || ""}</p>
          </article>
        `;
      })
      .join("");
  }

  /**
   * Updates the DOM grid by calling renderSocieties(filteredList).
   */
  function updateResults() {
    const filteredList = filterSocieties();

    // Update optional results count badge if present
    const countEl = document.getElementById("searchResultCount");
    if (countEl) {
      countEl.textContent = `${filteredList.length} ${
        filteredList.length === 1 ? "society" : "societies"
      } found`;
    }

    // Call global renderSocieties() from app.js if available, else fallback
    if (typeof window.renderSocieties === "function") {
      window.renderSocieties(filteredList);
    } else {
      fallbackRenderSocieties(filteredList);
    }

    return filteredList;
  }

  /**
   * Builds default search UI inside #search-section ONLY if #searchInput isn't already in the HTML.
   */
  function ensureSearchUI() {
    if (document.getElementById("searchInput")) return;

    const searchSection = document.getElementById("search-section");
    if (!searchSection) return;

    // Collect unique domains/types from SOCIETY_DATA for filter chips
    const domainSet = new Set(["All"]);
    getAllSocieties().forEach((society) => {
      if (Array.isArray(society.types)) {
        society.types.forEach((t) => domainSet.add(t));
      }
      if (society.domain) {
        domainSet.add(society.domain);
      }
    });

    const chipsHtml = Array.from(domainSet)
      .map(
        (domain) => `
          <button
            type="button"
            class="domain-chip ${domain === "All" ? "active" : ""}"
            data-domain="${domain}"
          >
            ${domain}
          </button>
        `
      )
      .join("");

    searchSection.innerHTML = `
      <div class="search-controls">
        <input
          type="search"
          id="searchInput"
          placeholder="Search by name, Dex # (e.g. 001), domain, or keywords..."
          aria-label="Search KIIT societies"
          autocomplete="off"
        />
        <select id="sortSelect" aria-label="Sort societies">
          <option value="dex-asc">Sort: Dex # (Low → High)</option>
          <option value="dex-desc">Sort: Dex # (High → Low)</option>
          <option value="name-asc">Sort: Name (A → Z)</option>
          <option value="name-desc">Sort: Name (Z → A)</option>
        </select>
        <span id="searchResultCount" class="result-count"></span>
      </div>
      <div id="domainFilters" class="domain-filters">${chipsHtml}</div>
    `;
  }

  /**
   * Attaches debounced input listener to #searchInput, plus filter chips & sort listeners.
   */
  function initSearchEngine() {
    ensureSearchUI();

    const searchInput = document.getElementById("searchInput");
    const sortSelect = document.getElementById("sortSelect");
    const domainChips = document.querySelectorAll(".domain-chip, [data-domain]");

    // 1. Debounced (150ms) real-time search on #searchInput
    if (searchInput) {
      const handleSearchInput = debounce((event) => {
        searchState.query = event.target.value;
        updateResults();
      }, 150);

      searchInput.addEventListener("input", handleSearchInput);
    }

    // 2. Domain filter chips
    domainChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        const selected = chip.dataset.domain || chip.textContent.trim();
        searchState.domain = selected;

        domainChips.forEach((btn) => btn.classList.remove("active"));
        chip.classList.add("active");

        updateResults();
      });
    });

    // 3. Sort dropdown
    if (sortSelect) {
      sortSelect.addEventListener("change", (event) => {
        searchState.sortBy = event.target.value;
        updateResults();
      });
    }

    // Initial render
    updateResults();
    console.log("SocietyDex search.js initialized and listening on #searchInput.");
  }

  // Expose API globally so app.js or tests can reuse it
  window.SocietySearch = {
    debounce,
    matchesQuery,
    matchesDomain,
    filterSocieties,
    updateResults,
    state: searchState,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSearchEngine);
  } else {
    initSearchEngine();
  }
})();