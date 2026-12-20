<script lang="ts">
  /* global HTMLInputElement, PointerEvent */
  import { SvelteMap } from "svelte/reactivity";
  import DisplayFields from "./DisplayFields.svelte";
  import {
    draftOfSettings,
    settingsOfDraft,
    type ConfigDirectionMapping,
    type ConfigPage,
    type ConfigPageEdit,
    type ConfigPageStop,
    type ConfigPageStopEdit,
    type DisplayDraft,
    type DisplaySettings,
    type NewConfigPage,
    type NewConfigStop,
  } from "../utils/config-pages.js";
  import {
    API_PROVIDERS,
    stationSearchFor,
  } from "../adapters/provider-registry.js";
  import { CompositeDepartureRepository } from "../adapters/composite-departure-repository.js";
  import {
    createStopConfiguration,
    type StopConfiguration,
  } from "../domain/models/stop-configuration.js";
  import {
    destinationPattern,
    linePattern,
    observedLines,
    type ObservedLine,
  } from "../application/services/observed-lines.js";

  let {
    pages,
    defaults,
    onReorder,
    onReorderStop,
    onRemovePage,
    onRemoveStop,
    onApplyPage,
    onApplyStop,
    onApplyPageDisplay,
    onApplyDefaults,
    onAddPage,
    onAddStop,
    onConvert,
    onNestedChange,
    proxyUrl,
  }: {
    pages: ConfigPage[];
    /** The file's own display settings, which every page inherits. */
    defaults: DisplaySettings;
    onReorder: (from: number, to: number) => void;
    onReorderStop: (pageIndex: number, from: number, to: number) => void;
    onRemovePage: (index: number) => void;
    onRemoveStop: (pageIndex: number, stopIndex: number) => void;
    onApplyPage: (index: number, edit: ConfigPageEdit) => void;
    onApplyStop: (
      pageIndex: number,
      stopIndex: number,
      edit: ConfigPageStopEdit,
    ) => void;
    onApplyPageDisplay: (index: number, values: DisplaySettings) => void;
    onApplyDefaults: (values: DisplaySettings) => void;
    onAddPage: (page: NewConfigPage) => void;
    onAddStop: (pageIndex: number, stop: NewConfigStop) => void;
    /** Turns a server-format file's stops into routes, as a reviewable edit. */
    onConvert: () => void;
    /** Called when the innermost open level changes, for the Back/Done label. */
    onNestedChange?: (nested: boolean) => void;
    /** The configured CORS proxy, for providers that need it. */
    proxyUrl?: string;
  } = $props();

  /**
   * One context at a time: a page, one of its stops, one of that stop's
   * headings, or one form. Opening one closes the others, so the dialog never
   * grows into a wall of fields on a phone.
   */
  let openPage = $state<number | null>(null);
  let openStop = $state<number | null>(null);
  let openHeading = $state<number | null>(null);
  let openForm = $state<"page" | "defaults" | "add-stop" | "new-page" | null>(
    null,
  );
  /** What is being deleted: "page:0", "stop:0:1". */
  let confirming = $state<string | null>(null);

  type DragRole = "page" | "stop";

  /** A drag in flight: what is moved, and where it would land. */
  let drag = $state<{
    role: DragRole;
    pageIndex: number;
    from: number;
    over: number;
  } | null>(null);

  /** The reorder result read out once per move, not once per node. */
  let announcement = $state("");

  /** Set after a row drag so its release does not also open or close the row. */
  let suppressRowClick = false;
  const DRAG_THRESHOLD_PX = 6;

  function announce(message: string) {
    announcement = "";
    requestAnimationFrame(() => {
      announcement = message;
    });
  }

  function reorderRows(role: DragRole, pageIndex: number): HTMLElement[] {
    const selector =
      role === "page"
        ? ".cfg [data-role='page']"
        : `.cfg [data-role='stop-row'][data-page="${pageIndex}"]`;
    return [...document.querySelectorAll<HTMLElement>(selector)];
  }

  /**
   * Dragging a route or a stop by its grip. Nothing moves until the pointer is
   * released, and Escape or a cancelled pointer leaves the order as it was.
   */
  function startDrag(
    event: PointerEvent,
    role: DragRole,
    from: number,
    pageIndex = -1,
  ) {
    if (event.button > 0) {
      return;
    }
    event.preventDefault();
    beginDrag(
      event.pointerId ?? 0,
      event.currentTarget as HTMLElement,
      role,
      from,
      pageIndex,
    );
  }

  /**
   * A mouse can also start the drag on the row text; touch keeps its scroll
   * gesture and uses the grip. A small movement first leaves a click a click.
   */
  function startRowDrag(
    event: PointerEvent,
    role: DragRole,
    from: number,
    pageIndex = -1,
  ) {
    if (event.button > 0 || event.pointerType === "touch") {
      return;
    }
    const pointerId = event.pointerId ?? 0;
    const handle = event.currentTarget as HTMLElement;
    const startX = event.clientX;
    const startY = event.clientY;

    const stopWaiting = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stopWaiting);
      window.removeEventListener("pointercancel", stopWaiting);
    };
    const move = (moveEvent: PointerEvent) => {
      if ((moveEvent.pointerId ?? 0) !== pointerId) {
        return;
      }
      if (
        Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <
        DRAG_THRESHOLD_PX
      ) {
        return;
      }
      stopWaiting();
      beginDrag(pointerId, handle, role, from, pageIndex);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stopWaiting);
    window.addEventListener("pointercancel", stopWaiting);
  }

  function beginDrag(
    pointerId: number,
    handle: HTMLElement,
    role: DragRole,
    from: number,
    pageIndex: number,
  ) {
    try {
      handle.setPointerCapture?.(pointerId);
    } catch {
      // Synthetic pointer events do not always have a capturable pointer.
    }

    drag = { role, pageIndex, from, over: from };

    const move = (moveEvent: PointerEvent) => {
      if ((moveEvent.pointerId ?? 0) !== pointerId || drag === null) {
        return;
      }
      const rows = reorderRows(role, pageIndex);
      const at = rows.findIndex((row) => {
        const rect = row.getBoundingClientRect();
        return moveEvent.clientY <= rect.top + rect.height / 2;
      });
      const over = at === -1 ? rows.length - 1 : at;
      drag = { ...drag, over: Math.max(0, over) };
    };

    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", abort);
      window.removeEventListener("keydown", escape);
      try {
        handle.releasePointerCapture?.(pointerId);
      } catch {
        // Nothing was captured by this handle.
      }
      const ended = drag;
      drag = null;
      if (ended === null) {
        return;
      }
      suppressRowClick = true;
      setTimeout(() => {
        suppressRowClick = false;
      }, 0);
      if (!commit || ended.from === ended.over) {
        return;
      }
      moveRow(ended.role, ended.pageIndex, ended.from, ended.over);
    };

    const drop = () => finish(true);
    const abort = () => finish(false);
    const escape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") {
        finish(false);
      }
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", abort);
    window.addEventListener("keydown", escape);
  }

  /** Moves one row and says where it landed, for pointer and keyboard alike. */
  function moveRow(
    role: DragRole,
    pageIndex: number,
    from: number,
    to: number,
  ) {
    if (role === "page") {
      const title = pages[from]?.title ?? "route";
      onReorder(from, to);
      announce(`Moved ${title} to position ${to + 1} of ${pages.length}.`);
      return;
    }
    const page = pages[pageIndex];
    const name = page?.stops[from]?.name ?? "stop";
    onReorderStop(pageIndex, from, to);
    announce(
      `Moved ${name} to position ${to + 1} of ${page?.stops.length ?? 0}.`,
    );
  }

  /** Alt+Arrow on a grip moves the row one place, the keyboard twin of a drag. */
  function keyboardReorder(
    event: KeyboardEvent,
    role: DragRole,
    index: number,
    pageIndex = -1,
  ) {
    if (
      !event.altKey ||
      (event.key !== "ArrowUp" && event.key !== "ArrowDown")
    ) {
      return;
    }
    const to = event.key === "ArrowUp" ? index - 1 : index + 1;
    const count =
      role === "page" ? pages.length : (pages[pageIndex]?.stops.length ?? 0);
    if (to < 0 || to >= count) {
      return;
    }
    event.preventDefault();
    moveRow(role, pageIndex, index, to);
  }

  /** The line whose destinations are shown, and the filter over the lines. */
  let openLine = $state<string | null>(null);
  let lineFilter = $state("");

  let pageDraft = $state<{
    path: string;
    title: string;
    settings: DisplayDraft;
  } | null>(null);
  let defaultsDraft = $state<DisplayDraft | null>(null);
  let newPageDraft = $state<{ path: string; title: string } | null>(null);

  let stopQuery = $state("");
  let stopProvider = $state<string>("mvg");
  let stopMatches = $state<NewConfigStop[]>([]);
  let isSearchingStops = $state(false);
  let stopSearchProblem = $state("");

  /** The lines each stop's departures showed, by station id. */
  const linesByStop = new SvelteMap<string, ObservedLine[]>();
  const linesLoading = new SvelteMap<string, boolean>();
  const linesProblem = new SvelteMap<string, string>();

  /** What an unset key means: the domain's own defaults, shown in the fields. */
  const stopDefaults: StopConfiguration = createStopConfiguration({
    stationId: "",
    stationName: "",
  });

  // A page or a stop that just went away must not leave its context open.
  $effect(() => {
    if (openPage !== null && openPage >= pages.length) {
      openPage = null;
      openStop = null;
      openHeading = null;
    }
    const stops = openPage === null ? undefined : pages[openPage]?.stops;
    if (stops && openStop !== null && openStop >= stops.length) {
      openStop = null;
      openHeading = null;
    }
  });

  function togglePage(index: number) {
    const opening = openPage !== index;
    openPage = opening ? index : null;
    openStop = null;
    openHeading = null;
    confirming = null;
    if (!opening) {
      openForm = null;
    }
  }

  function toggleStop(index: number, stop: ConfigPageStop) {
    const opening = openStop !== index;
    openStop = opening ? index : null;
    openHeading = null;
    openForm = null;
    openLine = null;
    lineFilter = "";
    confirming = null;
    if (opening) {
      void loadLines(stop);
    }
  }

  function toggleHeading(index: number) {
    openHeading = openHeading === index ? null : index;
    openLine = null;
    lineFilter = "";
  }

  const hasOpenContext = $derived(
    confirming !== null ||
      openForm !== null ||
      openHeading !== null ||
      openStop !== null ||
      openPage !== null ||
      openLine !== null,
  );

  $effect(() => {
    onNestedChange?.(hasOpenContext);
  });

  /**
   * Closes the innermost open level, the next step back in the configurator's
   * stack. False when the tree is at its root and the screen may close.
   */
  export function popContext(): boolean {
    if (confirming !== null) {
      confirming = null;
      return true;
    }
    if (openForm !== null) {
      toggleForm(openForm);
      return true;
    }
    if (openHeading !== null) {
      openHeading = null;
      openLine = null;
      lineFilter = "";
      return true;
    }
    if (openStop !== null) {
      openStop = null;
      openHeading = null;
      openLine = null;
      lineFilter = "";
      return true;
    }
    if (openPage !== null) {
      openPage = null;
      openStop = null;
      openHeading = null;
      openForm = null;
      return true;
    }
    return false;
  }

  function toggleForm(form: "page" | "defaults" | "add-stop" | "new-page") {
    const opening = openForm !== form;
    openForm = opening ? form : null;
    confirming = null;
    if (!opening) {
      pageDraft = null;
      defaultsDraft = null;
      newPageDraft = null;
    }
  }

  /* ---- the page's own form ---- */

  function openPageForm(page: ConfigPage) {
    pageDraft = {
      path: page.path,
      title: page.title,
      settings: draftOfSettings(page.display),
    };
    toggleForm("page");
  }

  /** Why the draft cannot be applied, or "" while it can. */
  const pathProblem = $derived.by(() => {
    const draft = pageDraft;
    if (draft === null || openPage === null) {
      return "";
    }
    const path = draft.path.trim();
    if (!path.startsWith("/")) {
      return "A path starts with a slash, like /work.";
    }
    return pages.some((page, at) => at !== openPage && page.path === path)
      ? "Another page already uses this path."
      : "";
  });

  /**
   * Only the page's own text and settings: the stops are edited where they are
   * shown, so this form leaves their headings exactly as they are.
   */
  function applyPageDraft(index: number) {
    if (pageDraft === null || pathProblem !== "") {
      return;
    }
    const edit: ConfigPageEdit = {
      path: pageDraft.path.trim(),
      title: pageDraft.title,
      stops: pages[index].stops.map((stop) => ({
        label: stop.label,
        showUngrouped: stop.showUngrouped,
      })),
    };
    const settings = settingsOfDraft(pageDraft.settings);
    openForm = null;
    pageDraft = null;
    onApplyPage(index, edit);
    onApplyPageDisplay(index, settings);
  }

  function applyDefaults() {
    if (defaultsDraft === null) {
      return;
    }
    const values = settingsOfDraft(defaultsDraft);
    defaultsDraft = null;
    openForm = null;
    onApplyDefaults(values);
  }

  /* ---- a stop ---- */

  function applyStop(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    change: Partial<ConfigPageStopEdit>,
  ) {
    onApplyStop(pageIndex, stopIndex, {
      label: stop.label,
      showUngrouped: stop.showUngrouped,
      directions: stop.directions,
      ...change,
    });
  }

  /** The stop's headings with the one at `headingIndex` replaced. */
  function withHeading(
    stop: ConfigPageStop,
    headingIndex: number,
    heading: ConfigDirectionMapping,
  ): ConfigDirectionMapping[] {
    return stop.directions.map((existing, at) =>
      at === headingIndex ? heading : existing,
    );
  }

  function addHeading(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
  ) {
    openHeading = stop.directions.length;
    // A direction without a name would be dropped on the way into the file, so a
    // new one starts with a name that says what it is until it is renamed.
    applyStop(pageIndex, stopIndex, stop, {
      directions: [
        ...stop.directions,
        { direction: `->${stop.directions.length + 1}`, patterns: [] },
      ],
    });
  }

  function removeHeading(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
  ) {
    openHeading = null;
    applyStop(pageIndex, stopIndex, stop, {
      directions: stop.directions.filter((_, at) => at !== headingIndex),
    });
  }

  /** A heading keeps its matches when it is renamed. */
  function renameHeading(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
    name: string,
  ) {
    const heading = stop.directions[headingIndex];
    if (name.trim() === "" || name === heading.direction) {
      return;
    }
    applyStop(pageIndex, stopIndex, stop, {
      directions: withHeading(stop, headingIndex, {
        ...heading,
        direction: name,
      }),
    });
  }

  /**
   * A direction is a filter, and its matches are plain text: adding one takes
   * the text as given ("18", "18 Stachus", "Stachus"), editing one rewrites
   * just that line, and an emptied match is dropped.
   */
  function showMatches() {
    requestAnimationFrame(() => {
      document
        .querySelector('[data-role="matches"]')
        ?.scrollIntoView({ block: "nearest" });
    });
  }

  function addMatch(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
    text: string,
  ) {
    const pattern = text.trim();
    const heading = stop.directions[headingIndex];
    if (pattern === "" || heading.patterns.includes(pattern)) {
      return;
    }
    applyStop(pageIndex, stopIndex, stop, {
      directions: withHeading(stop, headingIndex, {
        ...heading,
        patterns: [...heading.patterns, pattern],
      }),
    });
    showMatches();
  }

  function setMatch(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
    patternIndex: number,
    text: string,
  ) {
    const heading = stop.directions[headingIndex];
    const pattern = text.trim();
    if (pattern === "" || pattern === heading.patterns[patternIndex]) {
      return;
    }
    applyStop(pageIndex, stopIndex, stop, {
      directions: withHeading(stop, headingIndex, {
        ...heading,
        patterns: heading.patterns.map((existing, at) =>
          at === patternIndex ? pattern : existing,
        ),
      }),
    });
  }

  function removeMatch(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
    patternIndex: number,
  ) {
    const heading = stop.directions[headingIndex];
    applyStop(pageIndex, stopIndex, stop, {
      directions: withHeading(stop, headingIndex, {
        ...heading,
        patterns: heading.patterns.filter((_, at) => at !== patternIndex),
      }),
    });
  }

  function addTypedMatch(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    headingIndex: number,
    input: HTMLInputElement,
  ) {
    const text = input.value;
    input.value = "";
    addMatch(pageIndex, stopIndex, stop, headingIndex, text);
  }

  /** A count from a form field: `null` empties it, `undefined` is not a number. */
  function countFrom(text: string): number | null | undefined {
    const trimmed = text.trim();
    if (trimmed === "") {
      return null;
    }
    const value = Number(trimmed);

    return Number.isInteger(value) && value >= 0 ? value : undefined;
  }

  type CountField = "maxDepartures" | "perLineDepartures" | "hoursInAdvance";

  function applyCount(
    pageIndex: number,
    stopIndex: number,
    stop: ConfigPageStop,
    field: CountField,
    input: HTMLInputElement,
  ) {
    const value = countFrom(input.value);
    if (value === undefined) {
      input.value = String(stop[field] ?? "");
      return;
    }
    if (value === (stop[field] ?? null)) {
      return;
    }
    if (field === "maxDepartures") {
      applyStop(pageIndex, stopIndex, stop, { maxDepartures: value });
    } else if (field === "perLineDepartures") {
      applyStop(pageIndex, stopIndex, stop, { perLineDepartures: value });
    } else {
      applyStop(pageIndex, stopIndex, stop, { hoursInAdvance: value });
    }
  }

  /* ---- the lines a stop's departures showed ---- */

  /**
   * The API is asked once per stop: its departures say which lines can be
   * matched, and one pattern for a line is enough when its destinations do not
   * matter. A stop the API cannot answer for keeps the matches typed by hand.
   */
  async function loadLines(stop: ConfigPageStop) {
    const id = stop.stationId;
    if (id === "" || linesByStop.has(id) || linesLoading.get(id) === true) {
      return;
    }

    linesLoading.set(id, true);
    linesProblem.delete(id);
    try {
      const departures = await new CompositeDepartureRepository(
        [
          createStopConfiguration({
            stationId: id,
            stationName: stop.name,
            apiProvider: stop.apiProvider ?? "mvg",
          }),
        ],
        proxyUrl,
      ).getDepartures(id, { limit: 100 });
      linesByStop.set(id, observedLines(departures));
    } catch (error) {
      linesProblem.set(
        id,
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      linesLoading.delete(id);
    }
  }

  function linesShownFor(stop: ConfigPageStop): ObservedLine[] {
    return linesByStop.get(stop.stationId) ?? [];
  }

  /** The stop's lines that the filter box leaves - a big stop needs one. */
  function shownLines(stop: ConfigPageStop): ObservedLine[] {
    const filter = lineFilter.trim().toLowerCase();
    const lines = linesShownFor(stop);
    if (filter === "") {
      return lines;
    }

    return lines.filter(
      (line) =>
        line.line.toLowerCase().includes(filter) ||
        line.destinations.some((destination) =>
          destination.toLowerCase().includes(filter),
        ),
    );
  }

  /* ---- adding a stop ---- */

  function openStopSearch() {
    stopQuery = "";
    stopProvider = "mvg";
    stopMatches = [];
    stopSearchProblem = "";
    toggleForm("add-stop");
  }

  async function searchStops() {
    if (stopQuery.trim() === "") {
      return;
    }
    isSearchingStops = true;
    stopSearchProblem = "";
    try {
      const stations = await stationSearchFor(
        stopProvider,
        proxyUrl,
      ).searchStations(stopQuery);
      stopMatches = stations.map((station) => ({
        stationId: station.id,
        stationName: station.name,
        apiProvider: stopProvider === "mvg" ? undefined : stopProvider,
      }));
      stopSearchProblem =
        stopMatches.length === 0
          ? `No stop matches “${stopQuery.trim()}”.`
          : "";
    } catch (error) {
      stopSearchProblem =
        error instanceof Error ? error.message : String(error);
    } finally {
      isSearchingStops = false;
    }
  }

  function addStop(pageIndex: number, stop: NewConfigStop) {
    openForm = null;
    stopMatches = [];
    stopQuery = "";
    onAddStop(pageIndex, stop);
  }

  /* ---- a new page ---- */

  const newPageProblem = $derived.by(() => {
    const draft = newPageDraft;
    if (draft === null) {
      return "";
    }
    const path = draft.path.trim();
    if (!path.startsWith("/")) {
      return "A path starts with a slash, like /work.";
    }
    return pages.some((page) => page.path === path)
      ? "A page already uses this path."
      : "";
  });

  const canCreatePage = $derived(
    newPageDraft !== null &&
      newPageDraft.path.trim() !== "" &&
      newPageProblem === "",
  );

  function openNewPage() {
    if (openForm === "new-page") {
      return;
    }
    newPageDraft = { path: "", title: "" };
    toggleForm("new-page");
  }

  function applyNewPage() {
    if (newPageDraft === null || !canCreatePage) {
      return;
    }
    const page: NewConfigPage = {
      path: newPageDraft.path.trim(),
      title: newPageDraft.title.trim(),
    };
    newPageDraft = null;
    openForm = null;
    onAddPage(page);
  }

  /* ---- what the rows say ---- */

  /** The route's supporting line: how much it holds, and where it lives. */
  function pageSummary(page: ConfigPage): string {
    const count = page.stops.length;
    const stops = `${count} stop${count === 1 ? "" : "s"}`;

    return page.path === page.title ? stops : `${stops} · ${page.path}`;
  }

  function stopIdentity(stop: ConfigPageStop): string {
    if (stop.label.trim() !== "") {
      return stop.label.trim();
    }
    const parts: string[] = [];
    if (stop.platformFilter !== undefined) {
      parts.push(`Platform ${stop.platformFilter}`);
    }
    if (stop.stopPositionFilter !== undefined) {
      parts.push(`Stop position ${stop.stopPositionFilter}`);
    }
    return parts.join(" · ");
  }

  function stopSummary(stop: ConfigPageStop): string {
    const count = stop.directions.length;
    const directions =
      count === 0
        ? "no directions"
        : `${count} direction${count === 1 ? "" : "s"}`;
    const identity = stopIdentity(stop);

    return identity === "" ? directions : `${identity} · ${directions}`;
  }

  /** How many settings the defaults actually set, in the file's own words. */
  function settingsSummary(settings: DisplaySettings): string {
    const count = Object.keys(settings).length;

    return count === 0
      ? "nothing set here"
      : `${count} setting${count === 1 ? "" : "s"} set here`;
  }

  function headingTitle(heading: ConfigDirectionMapping): string {
    return heading.direction.trim() === "" ? "(unnamed)" : heading.direction;
  }

  function headingSummary(heading: ConfigDirectionMapping): string {
    const count = heading.patterns.length;

    return `${count} match${count === 1 ? "" : "es"}`;
  }
</script>

<!-- Small inline SVG icons for the configurator's controls. They are drawn by
     snippets, so they carry no scope class; the adjacent text or aria-label
     names the control and the icons stay aria-hidden. -->
{#snippet chevron(open: boolean)}
  <svg
    class={{ icon: true, chevron: true, "chevron-open": open }}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
{/snippet}

{#snippet plus()}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
{/snippet}

{#snippet grip()}
  <svg class="icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <circle cx="7" cy="5" r="1.5" />
    <circle cx="13" cy="5" r="1.5" />
    <circle cx="7" cy="10" r="1.5" />
    <circle cx="13" cy="10" r="1.5" />
    <circle cx="7" cy="15" r="1.5" />
    <circle cx="13" cy="15" r="1.5" />
  </svg>
{/snippet}

{#snippet pencil()}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
{/snippet}

{#snippet trash()}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
{/snippet}

{#snippet wand()}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      d="M15 4V2M15 10V8M11 6H9M21 6h-2M18.5 3.5l-1 1M18.5 8.5l-1-1M11.5 3.5l1 1M6 15l9-9 3 3-9 9H6v-3z"
    />
  </svg>
{/snippet}

{#snippet cross()}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
{/snippet}

<div class={{ cfg: true, "is-dragging": drag !== null }}>
  <div class="cfg-toolbar">
    <h3 class="cfg-title" id="cfg-routes-title">Routes</h3>
    <div class="toolbar-actions">
      <button
        type="button"
        class="button button-primary"
        data-role="add-page"
        aria-expanded={openForm === "new-page"}
        onclick={openNewPage}
      >
        {@render plus()}
        <span>Add route</span>
      </button>
    </div>
  </div>

  {#if openForm === "new-page" && newPageDraft}
    <div class="form" data-role="new-page-form">
      <label class="field">
        <span>Path</span>
        <input
          bind:value={newPageDraft.path}
          placeholder="/work"
          aria-label="New route path"
        />
      </label>
      <label class="field">
        <span>Title</span>
        <input
          bind:value={newPageDraft.title}
          placeholder="the path, unless you name it"
          aria-label="New route title"
        />
      </label>
      {#if newPageProblem}
        <p class="problem" role="alert">{newPageProblem}</p>
      {/if}
      <div class="actions">
        <button
          type="button"
          class="button button-secondary"
          onclick={() => toggleForm("new-page")}>Cancel</button
        >
        <button
          type="button"
          class="button button-primary"
          disabled={!canCreatePage}
          onclick={applyNewPage}
        >
          Create
        </button>
      </div>
    </div>
  {/if}

  <ul class="rows" aria-labelledby="cfg-routes-title">
    {#each pages as page, pageIndex (pageIndex)}
      <li class={{ branch: true, "is-open": openPage === pageIndex }}>
        {#if page.legacy}
          <!-- The board reads the top-level stops as the route at "/", so they
               are listed here - read only, because editing one means turning it
               into a route first, and that is a conversion, not a keystroke. -->
          <div class="page-row">
            <div class="row-open is-static">
              <span class="row-text">
                <span class="name">{page.title}</span>
                <span class="meta">{pageSummary(page)} · server format</span>
              </span>
            </div>
          </div>
          <div class="children">
            <p class="note">
              Stops outside any route, the way the server version wants them.
              The board shows them as “/”. Converting rewrites them as
              [[routes]], and you see the result before anything changes.
            </p>
            {#each page.stops as stop, stopIndex (stopIndex)}
              <div class="row sub">
                <div class="row-open is-static">
                  <span class="row-text">
                    <span class="name">{stop.name}</span>
                    <span class="meta">{stopSummary(stop)}</span>
                  </span>
                </div>
              </div>
            {/each}
            <div class="actions">
              <button
                type="button"
                class="button button-secondary"
                data-role="convert"
                onclick={onConvert}
              >
                {@render wand()}
                <span>Convert to routes…</span>
              </button>
            </div>
          </div>
        {:else}
          <div
            class={{
              "page-row": true,
              dragging: drag?.role === "page" && drag.from === pageIndex,
              "drop-before":
                drag?.role === "page" &&
                drag.over === pageIndex &&
                drag.from > pageIndex,
              "drop-after":
                drag?.role === "page" &&
                drag.over === pageIndex &&
                drag.from < pageIndex,
            }}
          >
            <button
              type="button"
              class="row-open"
              data-role="page"
              data-index={pageIndex}
              aria-expanded={openPage === pageIndex}
              onpointerdown={(event) =>
                startRowDrag(event, "page", pageIndex)}
              onclick={() => {
                if (suppressRowClick) {
                  suppressRowClick = false;
                  return;
                }
                togglePage(pageIndex);
              }}
            >
              {@render chevron(openPage === pageIndex)}
              <span class="row-text">
                <span class="name">{page.title}</span>
                <span class="meta">{pageSummary(page)}</span>
              </span>
            </button>
            <button
              type="button"
              class="grip"
              aria-label={`Reorder ${page.title}`}
              title={`Drag to reorder ${page.title}`}
              onpointerdown={(event) =>
                startDrag(event, "page", pageIndex)}
              onkeydown={(event) =>
                keyboardReorder(event, "page", pageIndex)}
            >
              {@render grip()}
            </button>
          </div>

          {#if openPage === pageIndex}
            <div class="children">
              {#if openForm === "page" && pageDraft}
                <div class="form" data-role="page-form">
                  <label class="field">
                    <span>Title</span>
                    <input
                      bind:value={pageDraft.title}
                      placeholder={page.path}
                      aria-label="Route title"
                    />
                  </label>
                  <label class="field">
                    <span>Path</span>
                    <input
                      bind:value={pageDraft.path}
                      aria-label="Route path"
                      aria-invalid={pathProblem !== ""}
                    />
                  </label>
                  {#if pathProblem}
                    <p class="problem" role="alert">{pathProblem}</p>
                  {/if}
                  <DisplayFields draft={pageDraft.settings} />
                  <div class="actions">
                    <button
                      type="button"
                      class="button button-secondary"
                      onclick={() => toggleForm("page")}>Cancel</button
                    >
                    <button
                      type="button"
                      class="button button-primary"
                      disabled={pathProblem !== ""}
                      onclick={() => applyPageDraft(pageIndex)}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              {:else if confirming === `page:${pageIndex}`}
                <div class="confirm" data-role="confirm-route">
                  <p>Delete route “{page.title}” and its stops?</p>
                  <div class="actions">
                    <button
                      type="button"
                      class="button button-secondary"
                      onclick={() => (confirming = null)}>Cancel</button
                    >
                    <button
                      type="button"
                      class="button button-danger"
                      onclick={() => {
                        confirming = null;
                        openPage = null;
                        onRemovePage(pageIndex);
                      }}
                    >
                      Delete route
                    </button>
                  </div>
                </div>
              {:else}
                <div class="actions node-actions">
                  <button
                    type="button"
                    class="button button-secondary"
                    data-role="page-settings"
                    aria-expanded={openForm === "page"}
                    onclick={() => openPageForm(page)}
                  >
                    {@render pencil()}
                    <span>Edit route</span>
                  </button>
                  <button
                    type="button"
                    class="button button-secondary danger"
                    aria-label={`Delete route ${page.title}`}
                    onclick={() => (confirming = `page:${pageIndex}`)}
                  >
                    {@render trash()}
                    <span>Delete route</span>
                  </button>
                </div>
              {/if}

              {#each page.stops as stop, stopIndex (stopIndex)}
                <div
                  class={{
                    "row": true,
                    sub: true,
                    dragging:
                      drag?.role === "stop" &&
                      drag.pageIndex === pageIndex &&
                      drag.from === stopIndex,
                    "drop-before":
                      drag?.role === "stop" &&
                      drag.pageIndex === pageIndex &&
                      drag.over === stopIndex &&
                      drag.from > stopIndex,
                    "drop-after":
                      drag?.role === "stop" &&
                      drag.pageIndex === pageIndex &&
                      drag.over === stopIndex &&
                      drag.from < stopIndex,
                  }}
                  data-role="stop-row"
                  data-page={pageIndex}
                  data-index={stopIndex}
                >
                  <button
                    type="button"
                    class="row-open"
                    data-role="stop"
                    aria-expanded={openStop === stopIndex}
                    onpointerdown={(event) =>
                      startRowDrag(event, "stop", stopIndex, pageIndex)}
                    onclick={() => {
                      if (suppressRowClick) {
                        suppressRowClick = false;
                        return;
                      }
                      toggleStop(stopIndex, stop);
                    }}
                  >
                    {@render chevron(openStop === stopIndex)}
                    <span class="row-text">
                      <span class="name">{stop.name}</span>
                      <span class="meta">{stopSummary(stop)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="grip"
                    aria-label={`Reorder ${stop.name}`}
                    title={`Drag to reorder ${stop.name}`}
                    onpointerdown={(event) =>
                      startDrag(event, "stop", stopIndex, pageIndex)}
                    onkeydown={(event) =>
                      keyboardReorder(event, "stop", stopIndex, pageIndex)}
                  >
                    {@render grip()}
                  </button>
                </div>

                {#if openStop === stopIndex}
                  <div class="children">
                    <label class="field">
                      <span>Name</span>
                      <input
                        value={stop.name}
                        aria-label={`Name of ${stop.name}`}
                        onchange={(event) =>
                          applyStop(pageIndex, stopIndex, stop, {
                            name: event.currentTarget.value,
                          })}
                      />
                    </label>
                    <label class="field">
                      <span>Unmatched show under</span>
                      <input
                        value={stop.label}
                        placeholder="Other"
                        aria-label={`Heading for ${stop.name}`}
                        onchange={(event) =>
                          applyStop(pageIndex, stopIndex, stop, {
                            label: event.currentTarget.value,
                          })}
                      />
                    </label>
                    <label class="check">
                      <input
                        type="checkbox"
                        checked={stop.showUngrouped}
                        aria-label={`Show unmatched departures of ${stop.name}`}
                        onchange={(event) =>
                          applyStop(pageIndex, stopIndex, stop, {
                            showUngrouped: event.currentTarget.checked,
                          })}
                      />
                      <span>Show what matches no direction</span>
                    </label>
                    <div class="grid">
                      <label class="field">
                        <span>Rows / stop</span>
                        <input
                          type="number"
                          min="0"
                          value={stop.maxDepartures ?? ""}
                          placeholder={String(
                            stopDefaults.maxDeparturesPerStop,
                          )}
                          aria-label={`Rows per stop at ${stop.name}`}
                          onchange={(event) =>
                            applyCount(
                              pageIndex,
                              stopIndex,
                              stop,
                              "maxDepartures",
                              event.currentTarget,
                            )}
                        />
                      </label>
                      <label class="field">
                        <span>Rows / line</span>
                        <input
                          type="number"
                          min="0"
                          value={stop.perLineDepartures ?? ""}
                          placeholder={String(
                            stopDefaults.maxDeparturesPerRoute,
                          )}
                          aria-label={`Rows per line at ${stop.name}`}
                          onchange={(event) =>
                            applyCount(
                              pageIndex,
                              stopIndex,
                              stop,
                              "perLineDepartures",
                              event.currentTarget,
                            )}
                        />
                      </label>
                      <label class="field">
                        <span>Hours ahead</span>
                        <input
                          type="number"
                          min="0"
                          value={stop.hoursInAdvance ?? ""}
                          placeholder="all"
                          aria-label={`Hours ahead at ${stop.name}`}
                          onchange={(event) =>
                            applyCount(
                              pageIndex,
                              stopIndex,
                              stop,
                              "hoursInAdvance",
                              event.currentTarget,
                            )}
                        />
                      </label>
                    </div>

                    {#each stop.directions as heading, headingIndex (headingIndex)}
                      <div class="row sub2">
                        <button
                          type="button"
                          class="row-open"
                          data-role="direction"
                          aria-expanded={openHeading === headingIndex}
                          onclick={() => toggleHeading(headingIndex)}
                        >
                          {@render chevron(openHeading === headingIndex)}
                          <span class="row-text">
                            <span class="name">{headingTitle(heading)}</span>
                            <span class="meta">{headingSummary(heading)}</span>
                          </span>
                        </button>
                      </div>

                      {#if openHeading === headingIndex}
                        <div class="children">
                          <label class="field">
                            <span>Filter heading</span>
                            <input
                              value={heading.direction}
                              placeholder="e.g. ->City"
                              aria-label={`Filter heading for direction ${headingIndex + 1} of ${stop.name}`}
                              onchange={(event) =>
                                renameHeading(
                                  pageIndex,
                                  stopIndex,
                                  stop,
                                  headingIndex,
                                  event.currentTarget.value,
                                )}
                            />
                          </label>
                          <p class="note">
                            Departures appear under this heading when their
                            type, line or destination contains any match below.
                          </p>

                          <!-- A direction is a filter: every match is kept as
                             text, so "18 Stachus", "18" and "Stachus" all work
                             and stay editable instead of being toggled away. -->
                          <div class="matches" data-role="matches">
                            <p class="filter-label">Match text</p>
                            {#if heading.patterns.length === 0}
                              <p class="note">
                                No match yet — this filter shows nothing.
                              </p>
                            {/if}
                            {#each heading.patterns as pattern, patternIndex (patternIndex)}
                              <div class="match" data-role="match">
                                <input
                                  value={pattern}
                                  aria-label={`Match text ${patternIndex + 1} of ${headingTitle(heading)}`}
                                  onchange={(event) =>
                                    setMatch(
                                      pageIndex,
                                      stopIndex,
                                      stop,
                                      headingIndex,
                                      patternIndex,
                                      event.currentTarget.value,
                                    )}
                                />
                                <button
                                  type="button"
                                  class="icon-button"
                                  aria-label={`Remove match text ${pattern || patternIndex + 1} from ${headingTitle(heading)}`}
                                  onclick={() =>
                                    removeMatch(
                                      pageIndex,
                                      stopIndex,
                                      stop,
                                      headingIndex,
                                      patternIndex,
                                    )}
                                >
                                  {@render cross()}
                                </button>
                              </div>
                            {/each}
                          </div>

                          <label class="field">
                            <span>Add match text</span>
                            <input
                              placeholder="e.g. 18 Stachus, 18, or Stachus"
                              aria-label={`Add match text to direction ${headingIndex + 1} of ${stop.name}`}
                              onchange={(event) =>
                                addTypedMatch(
                                  pageIndex,
                                  stopIndex,
                                  stop,
                                  headingIndex,
                                  event.currentTarget,
                                )}
                            />
                          </label>

                          {#if linesLoading.get(stop.stationId)}
                            <p class="note">Loading the stop's lines…</p>
                          {:else if linesProblem.get(stop.stationId)}
                            <p class="problem" role="alert">
                              The lines could not be loaded: {linesProblem.get(
                                stop.stationId,
                              )}
                            </p>
                          {:else if linesByStop.has(stop.stationId)}
                            {#if linesShownFor(stop).length === 0}
                              <p class="note">The departures named no line.</p>
                            {:else}
                              {#if linesShownFor(stop).length > 6}
                                <label class="field">
                                  <span>Search lines and destinations</span>
                                  <input
                                    value={lineFilter}
                                    placeholder="18, S3, Stachus…"
                                    aria-label={`Search lines and destinations of ${stop.name}`}
                                    oninput={(event) =>
                                      (lineFilter = event.currentTarget.value)}
                                  />
                                </label>
                              {/if}
                              <p class="filter-label">
                                Pick a line or destination to add as match text
                              </p>
                              {#each shownLines(stop) as line (line.line)}
                                <div class="line-row">
                                  <button
                                    class={{
                                      chip: true,
                                      line: true,
                                      "is-on": heading.patterns.includes(
                                        line.line,
                                      ),
                                    }}
                                    aria-pressed={heading.patterns.includes(
                                      line.line,
                                    )}
                                    aria-label={`Add the line ${line.line} as match text`}
                                    title={`Add the line ${line.line} as match text`}
                                    onclick={() =>
                                      addMatch(
                                        pageIndex,
                                        stopIndex,
                                        stop,
                                        headingIndex,
                                        linePattern(line.line),
                                      )}
                                  >
                                    {line.line}
                                  </button>
                                  <button
                                    class="chip"
                                    aria-expanded={openLine === line.line}
                                    aria-label={`Show the ${line.destinations.length} destinations of ${line.line}`}
                                    title={`Show the ${line.destinations.length} destinations of ${line.line}`}
                                    onclick={() =>
                                      (openLine =
                                        openLine === line.line
                                          ? null
                                          : line.line)}
                                  >
                                    {line.destinations.length}
                                    {line.destinations.length === 1
                                      ? "destination"
                                      : "destinations"} ▾
                                  </button>
                                  {#if openLine === line.line}
                                    {#each line.destinations as destination (destination)}
                                      <button
                                        class={{
                                          chip: true,
                                          "is-on": heading.patterns.includes(
                                            destinationPattern(
                                              line.line,
                                              destination,
                                            ),
                                          ),
                                        }}
                                        aria-pressed={heading.patterns.includes(
                                          destinationPattern(
                                            line.line,
                                            destination,
                                          ),
                                        )}
                                        aria-label={`Add ${line.line} ${destination} as match text`}
                                        onclick={() =>
                                          addMatch(
                                            pageIndex,
                                            stopIndex,
                                            stop,
                                            headingIndex,
                                            destinationPattern(
                                              line.line,
                                              destination,
                                            ),
                                          )}
                                      >
                                        {destination}
                                      </button>
                                    {/each}
                                  {/if}
                                </div>
                              {/each}
                            {/if}
                          {:else}
                            <button
                              class="button button-secondary"
                              onclick={() => loadLines(stop)}
                            >
                              Load the stop's lines
                            </button>
                          {/if}

                          <button
                            type="button"
                            class="button button-secondary danger"
                            aria-label={`Delete direction ${headingTitle(heading)}`}
                            onclick={() =>
                              removeHeading(
                                pageIndex,
                                stopIndex,
                                stop,
                                headingIndex,
                              )}
                          >
                            {@render trash()}
                            <span>Delete direction</span>
                          </button>
                        </div>
                      {/if}
                    {/each}

                    <button
                      type="button"
                      class="row add"
                      data-role="add-direction"
                      onclick={() => addHeading(pageIndex, stopIndex, stop)}
                    >
                      {@render plus()}
                      <span class="name">Add direction</span>
                    </button>

                    {#if confirming === `stop:${pageIndex}:${stopIndex}`}
                      <div class="confirm" data-role="confirm-stop">
                        <p>Delete stop “{stop.name}”?</p>
                        <div class="actions">
                          <button
                            type="button"
                            class="button button-secondary"
                            onclick={() => (confirming = null)}>Cancel</button
                          >
                          <button
                            type="button"
                            class="button button-danger"
                            onclick={() => {
                              confirming = null;
                              openStop = null;
                              openHeading = null;
                              onRemoveStop(pageIndex, stopIndex);
                            }}
                          >
                            Delete stop
                          </button>
                        </div>
                      </div>
                    {:else}
                      <div class="actions node-actions">
                        <button
                          type="button"
                          class="button button-secondary danger"
                          aria-label={`Delete stop ${stop.name}`}
                          onclick={() =>
                            (confirming = `stop:${pageIndex}:${stopIndex}`)}
                        >
                          {@render trash()}
                          <span>Delete stop</span>
                        </button>
                      </div>
                    {/if}
                  </div>
                {/if}
              {/each}

              {#if openForm === "add-stop"}
                <div class="form" data-role="add-stop-form">
                  <label class="field">
                    <span>API</span>
                    <select
                      bind:value={stopProvider}
                      aria-label="Stop API provider"
                    >
                      {#each API_PROVIDERS as provider (provider.id)}
                        <option value={provider.id}>{provider.label}</option>
                      {/each}
                    </select>
                  </label>
                  <label class="field">
                    <span>Find a stop</span>
                    <input
                      bind:value={stopQuery}
                      placeholder="e.g. Giesing"
                      aria-label="Search a stop to add"
                      onkeydown={(event) => {
                        if (event.key === "Enter") {
                          void searchStops();
                        }
                      }}
                    />
                  </label>
                  <div class="actions">
                    <button
                      type="button"
                      class="button button-secondary"
                      onclick={() => toggleForm("add-stop")}>Cancel</button
                    >
                    <button
                      type="button"
                      class="button button-primary"
                      disabled={isSearchingStops || stopQuery.trim() === ""}
                      onclick={searchStops}
                    >
                      {isSearchingStops ? "Searching…" : "Search"}
                    </button>
                  </div>
                  {#if stopSearchProblem}
                    <p class="problem" role="alert">{stopSearchProblem}</p>
                  {/if}
                  {#each stopMatches as match (match.stationId)}
                    <button
                      type="button"
                      class="row sub"
                      onclick={() => addStop(pageIndex, match)}
                    >
                      <span class="name">{match.stationName}</span>
                      <span class="meta">{match.stationId}</span>
                      {@render plus()}
                    </button>
                  {/each}
                </div>
              {:else}
                <button
                  type="button"
                  class="row add"
                  data-role="add-stop"
                  onclick={openStopSearch}
                >
                  {@render plus()}
                  <span class="name">Add stop</span>
                </button>
              {/if}

            </div>
          {/if}
        {/if}
      </li>
    {/each}
  </ul>

  {#if pages.length === 0}
    <p class="note">
      This file has no stops and no routes yet. Add a route, or paste a config
      in the TOML tab.
    </p>
  {/if}
  <span class="visually-hidden" role="status">{announcement}</span>

  {#if openForm === "defaults" && defaultsDraft}
    <div class="form" data-role="defaults-form">
      <DisplayFields draft={defaultsDraft} />
      <div class="actions">
        <button
          type="button"
          class="button button-secondary"
          onclick={() => toggleForm("defaults")}>Cancel</button
        >
        <button
          type="button"
          class="button button-primary"
          onclick={applyDefaults}>Apply</button
        >
      </div>
    </div>
  {:else}
    <button
      type="button"
      class="row disclosure"
      data-role="defaults"
      aria-expanded={openForm === "defaults"}
      onclick={() => {
        defaultsDraft = draftOfSettings(defaults);
        toggleForm("defaults");
      }}
    >
      <span class="row-text">
        <span class="name">Defaults for every page</span>
        <span class="meta">{settingsSummary(defaults)}</span>
      </span>
      {@render chevron(openForm === "defaults")}
    </button>
  {/if}
</div>

<style>
  /* The dialog owns the type and the buttons; the configurator lays out a
     mobile-first tree: routes as cards, their stops nested under them with a
     leaf line, and each level's own actions right beneath its row. */
  .cfg {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    /* Material's advice for wide screens: keep the line length readable
       instead of stretching a list across a 27 inch display. */
    width: 100%;
    max-width: 44rem;
    margin: 0 auto;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 0.25rem 0 0.5rem;
    box-sizing: border-box;
    font-size: 0.9375rem;
    color: #111827;
  }

  .cfg.is-dragging,
  .cfg.is-dragging * {
    cursor: grabbing;
  }

  /* The snippets' <svg> elements carry no scope class; anchor their size at
     .cfg so every icon keeps the same box and every button lines up. */
  .cfg :global(.icon) {
    width: 1.25rem;
    height: 1.25rem;
    flex: 0 0 auto;
  }

  .cfg :global(.button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 2.75rem;
    line-height: 1;
  }

  .cfg-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .cfg-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #6b7280;
  }

  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    border-top: 1px solid #e5e7eb;
  }

  .branch {
    border-bottom: 1px solid #e5e7eb;
    background: transparent;
  }

  .row,
  .page-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.125rem;
    width: 100%;
    min-height: 3rem;
    min-width: 0;
    padding: 0;
    border: none;
    border-bottom: 1px solid #e5e7eb;
    background: transparent;
    color: #111827;
    font: inherit;
    text-align: left;
    box-sizing: border-box;
  }

  .page-row {
    border-bottom: none;
  }

  .row:last-child {
    border-bottom: none;
  }

  /* One tappable line: the chevron and label with what it holds underneath. */
  .row-open {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 3.5rem;
    padding: 0.35rem 0.25rem 0.35rem 0;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    touch-action: manipulation;
  }

  .row-open:hover {
    background: #f3f4f6;
  }

  .row-open:active {
    background: #e5e7eb;
  }

  /* A row the file decides, not the finger: no tap, no hover. */
  .row-open.is-static {
    cursor: default;
  }

  .row-open.is-static:hover,
  .row-open.is-static:active {
    background: transparent;
  }

  .row-text {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 auto;
    min-width: 0;
  }

  .row-text .name,
  .row-text .meta {
    display: block;
    flex: 0 1 auto;
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }

  .meta {
    min-width: 0;
    overflow-wrap: anywhere;
    color: #6b7280;
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .row .name {
    flex: 1 1 auto;
  }

  .dragging {
    opacity: 0.45;
  }

  .drop-before::after,
  .drop-after::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    z-index: 2;
    height: 2px;
    border-radius: 999px;
    background: #087bc4;
    pointer-events: none;
  }

  .drop-before::after {
    top: -1px;
  }

  .drop-after::after {
    bottom: -1px;
  }

  /* The grip is the only part that starts a drag; the rest of the row opens
     the node. It stays thumb-wide on a phone. */
  .grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 2.75rem;
    min-height: 2.75rem;
    padding: 0;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: #9ca3af;
    font: inherit;
    line-height: 1;
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .grip:hover {
    background: #f3f4f6;
    color: #374151;
  }

  .grip:active {
    cursor: grabbing;
  }

  /* The row's chevron turns a quarter turn to say "open". */
  .cfg :global(.chevron) {
    color: #087bc4;
    transition: transform 120ms ease;
  }

  .cfg :global(.chevron-open) {
    transform: rotate(90deg);
  }

  .row.sub {
    border-bottom: 1px solid #e5e7eb;
    background: transparent;
  }

  .row.sub .row-open {
    min-height: 3rem;
  }

  .row.sub .row-text .name {
    font-size: 0.9375rem;
  }

  .row.sub2 {
    min-height: 2.75rem;
    border-bottom: 1px solid #e5e7eb;
  }

  .row.sub2 .row-open {
    min-height: 2.75rem;
    padding-top: 0.2rem;
    padding-bottom: 0.2rem;
  }

  .row.sub2 .row-text .name {
    font-size: 0.875rem;
    font-weight: 500;
  }

  .row.add {
    justify-content: flex-start;
    min-height: 2.75rem;
    padding: 0.25rem 0.5rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: #087bc4;
    cursor: pointer;
  }

  .row.add:hover {
    background: #f3f4f6;
  }

  .row.add .name {
    color: inherit;
    font-weight: 500;
  }

  .row.disclosure {
    min-height: 3.25rem;
    padding: 0;
    border: none;
    border-top: 1px solid #e5e7eb;
    border-radius: 0;
    background: transparent;
    cursor: pointer;
  }

  .row.disclosure:hover {
    background: #f9fafb;
  }

  .children {
    --tree-line: #087bc4;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0.25rem 0 0.25rem 0.5rem;
    border-left: 1px solid var(--tree-line);
    min-width: 0;
    box-sizing: border-box;
  }

  .children .children {
    --tree-line: #0f766e;
  }

  .children .children .children {
    --tree-line: #a21caf;
  }

  /* Tight horizontal hairline from each branch rail to its direct row. */
  .children > .row::before {
    content: "";
    position: absolute;
    top: 50%;
    left: calc(-0.5rem - 1px);
    width: calc(0.5rem + 1px);
    height: 1px;
    background: var(--tree-line);
    pointer-events: none;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
    font-size: 0.8125rem;
    color: #4b5563;
  }

  .field input,
  .field select,
  .match input {
    width: 100%;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.4rem 0.5rem;
    border: 1px solid #d1d5db;
    border-radius: 0.375rem;
    background: #ffffff;
    color: #111827;
    font: inherit;
    font-size: 1rem;
    box-sizing: border-box;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    font-size: 0.9375rem;
    color: #111827;
  }

  .check input {
    flex: 0 0 auto;
    width: 1.25rem;
    height: 1.25rem;
    accent-color: #087bc4;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(5rem, 1fr));
    gap: 0.5rem;
  }

  .form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid #e5e7eb;
    border-radius: 0.5rem;
    background: #f9fafb;
    min-width: 0;
  }

  .note,
  .problem {
    margin: 0;
    font-size: 0.875rem;
  }

  .note {
    color: #4b5563;
  }

  .problem {
    color: #b91c1c;
  }

  .actions,
  .node-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .cfg .danger {
    border: 1px solid #fca5a5;
    background: transparent;
    color: #b91c1c;
    font-weight: 500;
  }

  .cfg .danger:hover:not(:disabled) {
    background: #fef2f2;
  }

  .confirm {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid #fecaca;
    border-radius: 0.5rem;
    background: #fef2f2;
    color: #991b1b;
  }

  .confirm p {
    margin: 0;
    font-size: 0.9375rem;
  }

  .matches {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .filter-label {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: #4b5563;
  }

  .icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0;
    border: 1px solid #d1d5db;
    border-radius: 0.375rem;
    background: #ffffff;
    color: #111827;
    font: inherit;
    cursor: pointer;
  }

  .line-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .chip {
    min-height: 2.5rem;
    max-width: 100%;
    padding: 0.25rem 0.75rem;
    border: 1px solid #d1d5db;
    border-radius: 0.375rem;
    background: #ffffff;
    color: #111827;
    font: inherit;
    font-size: 0.875rem;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip.line {
    min-width: 2.5rem;
    font-weight: 600;
  }

  /* A match the direction already holds: filled, and tapping it adds nothing. */
  .chip.is-on {
    background: #087bc4;
    border-color: #087bc4;
    color: #ffffff;
  }

  .match {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .row-open:focus-visible,
  .grip:focus-visible,
  .chip:focus-visible,
  .icon-button:focus-visible,
  .cfg :global(.button):focus-visible {
    outline: 2px solid #087bc4;
    outline-offset: 2px;
  }

  .visually-hidden:where(:not(:focus-within, :active)) {
    position: absolute !important;
    clip-path: inset(50%) !important;
    overflow: hidden !important;
    width: 1px !important;
    height: 1px !important;
    margin: -1px !important;
    padding: 0 !important;
    border: 0 !important;
    white-space: nowrap !important;
  }

  @media (prefers-reduced-motion: reduce) {
    .cfg :global(.chevron),
    .cfg :global(.button),
    .row-open,
    .grip {
      transition: none;
    }
  }

  /* Dark theme, the same shapes and the dialog's colours. */
  :global([data-theme="dark"]) .cfg,
  :global([data-theme="dark"]) .row,
  :global([data-theme="dark"]) .page-row,
  :global([data-theme="dark"]) .check {
    color: #f9fafb;
  }

  :global([data-theme="dark"]) .rows,
  :global([data-theme="dark"]) .branch,
  :global([data-theme="dark"]) .row.disclosure {
    border-color: #374151;
  }

  :global([data-theme="dark"]) .form {
    background: #111827;
    border-color: #374151;
  }

  :global([data-theme="dark"]) .row,
  :global([data-theme="dark"]) .row.sub,
  :global([data-theme="dark"]) .row.sub2 {
    border-bottom-color: #374151;
  }

  :global([data-theme="dark"]) .row-open:hover,
  :global([data-theme="dark"]) .grip:hover,
  :global([data-theme="dark"]) .row.disclosure:hover,
  :global([data-theme="dark"]) .row.add:hover {
    background: #1f2937;
  }

  :global([data-theme="dark"]) .row-open:active {
    background: #374151;
  }

  :global([data-theme="dark"]) .row .meta,
  :global([data-theme="dark"]) .note,
  :global([data-theme="dark"]) .field,
  :global([data-theme="dark"]) .filter-label,
  :global([data-theme="dark"]) .cfg-title {
    color: #9ca3af;
  }

  :global([data-theme="dark"]) .cfg :global(.chevron),
  :global([data-theme="dark"]) .row.add {
    color: #93c5fd;
  }


  :global([data-theme="dark"]) .children {
    --tree-line: #60a5fa;
  }

  :global([data-theme="dark"]) .children .children {
    --tree-line: #2dd4bf;
  }

  :global([data-theme="dark"]) .children .children .children {
    --tree-line: #e879f9;
  }

  :global([data-theme="dark"]) .drop-before::after,
  :global([data-theme="dark"]) .drop-after::after {
    background: #60a5fa;
  }

  :global([data-theme="dark"]) .field input,
  :global([data-theme="dark"]) .field select,
  :global([data-theme="dark"]) .match input,
  :global([data-theme="dark"]) .chip,
  :global([data-theme="dark"]) .icon-button {
    background: #1f2937;
    border-color: #4b5563;
    color: #f9fafb;
  }

  :global([data-theme="dark"]) .chip.is-on {
    background: #087bc4;
    border-color: #087bc4;
    color: #ffffff;
  }

  :global([data-theme="dark"]) .problem {
    color: #fca5a5;
  }

  :global([data-theme="dark"]) .cfg .danger {
    border-color: #fca5a5;
    color: #fca5a5;
  }

  :global([data-theme="dark"]) .cfg .danger:hover:not(:disabled) {
    background: #450a0a;
  }

  :global([data-theme="dark"]) .confirm {
    border-color: #7f1d1d;
    background: #450a0a;
    color: #fecaca;
  }

  :global([data-theme="dark"]) .grip {
    color: #6b7280;
  }

  :global([data-theme="dark"]) .grip:hover {
    color: #d1d5db;
  }
</style>
