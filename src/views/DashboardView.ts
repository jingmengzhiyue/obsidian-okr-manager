import {
	ItemView,
	Menu,
	Notice,
	TFile,
	WorkspaceLeaf,
	setIcon,
} from "obsidian";
import { OKRManager } from "../manager/OKRManager";
import { CheckInModal } from "../modals/CheckInModal";
import { ConfirmModal } from "../modals/ConfirmModal";
import { EditObjectiveModal } from "../modals/EditObjectiveModal";
import { NewKRModal } from "../modals/NewKRModal";
import { NewObjectiveModal } from "../modals/NewObjectiveModal";
import { PostponeObjectiveModal } from "../modals/PostponeObjectiveModal";
import { ClosePeriodModal } from "../modals/ClosePeriodModal";
import { PeriodTemplatesModal } from "../modals/PeriodTemplatesModal";
import { PeriodReviewsModal } from "../modals/PeriodReviewsModal";
import { SavePeriodTemplateModal } from "../modals/SavePeriodTemplateModal";
import { KeyResult, Objective, OKRPeriodInfo } from "../types";
import {
	getObjectiveDeadlineState,
	getObjectiveStatusLabel,
} from "../utils/objectiveStatus";
import { reorderKeyResultOrders } from "../utils/sort";
import {
	calculateKeyResultHealth,
	calculateObjectiveHealth,
	getNormalizedKeyResultWeight,
} from "../utils/health";

export const DASHBOARD_VIEW_TYPE = "okr-dashboard";

interface DashboardData {
	period: string;
	periods: string[];
	periodInfos: OKRPeriodInfo[];
	info: OKRPeriodInfo | null;
	objectives: Objective[];
	error: string | null;
}

export class DashboardView extends ItemView {
	private currentPeriod: string;
	private objectives: Objective[] = [];
	private currentPeriodInfo: OKRPeriodInfo | null = null;
	private showArchived = false;
	private krsMap: Map<string, KeyResult[]> = new Map();
	private renderDebounceTimer: number | null = null;
	private collapsedObjs = new Set<string>();
	private renderGeneration = 0;
	private renderedPeriod = "";
	private previousProgress = new Map<string, number>();
	private renderedProgress = new Map<string, number>();
	private progressUpdates: (() => void)[] = [];
	private draggingKR: {
		objectiveId: string;
		krId: string;
	} | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private manager: OKRManager,
	) {
		super(leaf);
		this.currentPeriod = "";
	}

	getViewType(): string {
		return DASHBOARD_VIEW_TYPE;
	}
	getDisplayText(): string {
		return this.manager.getI18n().t("dashboard.title");
	}
	getIcon(): string {
		return "target";
	}

	async onOpen(): Promise<void> {
		await this.render();
	}

	async onClose(): Promise<void> {
		this.renderGeneration += 1;
		if (this.renderDebounceTimer !== null) {
			window.clearTimeout(this.renderDebounceTimer);
			this.renderDebounceTimer = null;
		}
	}

	scheduleRender(): void {
		if (this.renderDebounceTimer !== null) {
			window.clearTimeout(this.renderDebounceTimer);
		}
		this.renderDebounceTimer = window.setTimeout(() => {
			this.renderDebounceTimer = null;
			void this.render();
		}, 150);
	}

	async render(): Promise<void> {
		const container = this.containerEl.children[1] as HTMLElement;
		if (!container) {
			return;
		}

		// Load everything before touching the page. The old content stays visible
		// meanwhile, and only the newest of several overlapping refreshes draws.
		const generation = ++this.renderGeneration;
		const requestedPeriod = this.currentPeriod;
		const data = await this.loadData();
		// A period chosen during loading has its own refresh scheduled already.
		if (
			generation !== this.renderGeneration ||
			requestedPeriod !== this.currentPeriod
		) {
			return;
		}

		const samePeriod = data.period === this.renderedPeriod;
		const scrollTop = samePeriod
			? (container.querySelector<HTMLElement>(".okr-list")?.scrollTop ?? 0)
			: 0;
		const restoreFocus = this.captureFocus(container);

		this.currentPeriod = data.period;
		this.renderedPeriod = data.period;
		this.currentPeriodInfo = data.info;
		this.objectives = data.objectives;
		this.krsMap = new Map(
			data.objectives.map((objective) => [objective.id, objective.keyResults]),
		);
		this.previousProgress = this.renderedProgress;
		this.renderedProgress = new Map();
		this.progressUpdates = [];

		container.empty();
		container.addClass("okr-dashboard");
		this.renderToolbar(container, data.periods, data.periodInfos);
		if (data.error !== null) {
			this.renderErrorState(container, data.error);
		} else {
			this.renderSummaryBar(container);
			if (this.isCurrentPeriodWritable()) {
				this.renderOverdueReminder(container);
			}
			this.renderList(container);
			this.renderFooter(container);
		}

		const list = container.querySelector<HTMLElement>(".okr-list");
		if (list) {
			list.scrollTop = scrollTop;
		}
		restoreFocus();
		this.playProgressUpdates(container);
	}

	private async loadData(): Promise<DashboardData> {
		const data: DashboardData = {
			period: this.currentPeriod,
			periods: [],
			periodInfos: [],
			info: null,
			objectives: [],
			error: null,
		};
		try {
			// Load periods one by one so damaged metadata only affects its own
			// period. That period stays selectable and shows its error when opened.
			const loaded = await Promise.all(
				(await this.manager.getAllPeriods()).map(async (period) => ({
					period,
					info: await this.manager.getPeriodInfo(period).catch(() => null),
				})),
			);
			const visible = loaded.filter(
				({ info }) => this.showArchived || info?.status !== "archived",
			);
			data.periods = visible.map(({ period }) => period);
			data.periodInfos = visible.flatMap(({ info }) => (info ? [info] : []));
			if (!data.periods.includes(data.period)) {
				data.period = data.periods[data.periods.length - 1] ?? "";
			}
			if (data.period) {
				const [objectives, info] = await Promise.all([
					this.manager.getObjectiveSummaries(data.period),
					this.manager.getPeriodInfo(data.period),
				]);
				data.objectives = objectives;
				data.info = info;
			}
		} catch (error) {
			data.error =
				error instanceof Error
					? this.t("dashboard.loadFailedWithReason", {
							message: error.message,
						})
					: this.t("dashboard.errorState");
		}
		return data;
	}

	/**
	 * Remember which control has focus, because a refresh replaces every element.
	 *
	 * Returns:
	 *     A function that focuses the matching control in the new content, if any.
	 */
	private captureFocus(container: HTMLElement): () => void {
		const focused = container.ownerDocument.activeElement;
		if (!focused || !container.contains(focused)) {
			return () => {};
		}
		// Rows and cards are identified by ID, so focus follows a reordered KR.
		const attribute = ["data-kr-id", "data-obj-id"].find((name) =>
			focused.closest(`[${name}]`),
		);
		const id = attribute
			? focused.closest(`[${attribute}]`)?.getAttribute(attribute)
			: null;
		const findControls = (): HTMLElement[] => {
			const scope = attribute
				? Array.from(
						container.querySelectorAll<HTMLElement>(`[${attribute}]`),
					).find((element) => element.getAttribute(attribute) === id)
				: container;
			return Array.from(
				scope?.querySelectorAll<HTMLElement>("button, select, input") ?? [],
			);
		};
		const index = findControls().findIndex((control) => control === focused);
		return () => findControls()[index]?.focus({ preventScroll: true });
	}

	/**
	 * Draw with the previously shown progress, then move to the current value.
	 * CSS transitions only run when an element changes after its first layout.
	 */
	private animateProgress(
		key: string,
		progress: number,
		draw: (value: number) => void,
	): void {
		const previous = this.previousProgress.get(key) ?? progress;
		this.renderedProgress.set(key, progress);
		draw(previous);
		if (previous !== progress) {
			this.progressUpdates.push(() => draw(progress));
		}
	}

	private playProgressUpdates(container: HTMLElement): void {
		if (this.progressUpdates.length === 0) {
			return;
		}
		// Reading a layout property makes the browser apply the old values first.
		void container.offsetWidth;
		this.progressUpdates.forEach((update) => update());
		this.progressUpdates = [];
	}

	private renderToolbar(
		container: HTMLElement,
		periods: string[],
		periodInfos: OKRPeriodInfo[],
	): void {
		const toolbar = container.createDiv("okr-toolbar");
		const left = toolbar.createDiv("okr-toolbar-left");
		left.createSpan({ cls: "okr-logo", text: "◎" });
		left.createSpan({
			cls: "okr-title",
			text: this.t("common.okr"),
		});

		const right = toolbar.createDiv("okr-toolbar-right");
		if (this.currentPeriodInfo) {
			right.createSpan({
				cls: `okr-badge okr-period-status-${this.currentPeriodInfo.status}`,
				text: this.t(`periodStatus.${this.currentPeriodInfo.status}`),
			});
		}
		const select = right.createEl("select", { cls: "okr-period-select" });
		if (periods.length === 0) {
			select.createEl("option", {
				value: "",
				text: this.t("dashboard.noPeriods"),
			});
			select.disabled = true;
		} else {
			for (const period of periods) {
				const info = periodInfos.find((item) => item.period === period);
				const periodLabel = this.manager
					.getParser()
					.formatPeriodLabel(period, undefined, this.manager.getI18n());
				const option = select.createEl("option", {
					value: period,
					text: info
						? `${periodLabel} · ${this.t(`periodStatus.${info.status}`)}`
						: periodLabel,
				});
				option.selected = period === this.currentPeriod;
			}
			select.addEventListener("change", (event) => {
				this.currentPeriod = (event.target as HTMLSelectElement).value;
				this.scheduleRender();
			});
		}

		if (this.isCurrentPeriodWritable()) {
			const addButton = right.createEl("button", {
				cls: "okr-btn-icon",
				text: "＋",
			});
			addButton.setAttribute("title", this.t("actions.newObjective"));
			addButton.setAttribute("aria-label", this.t("actions.newObjective"));
			addButton.addEventListener("click", () => this.openNewObjectiveModal());
		}

		const periodMenuButton = right.createEl("button", {
			cls: "okr-btn-icon",
			text: "⋯",
		});
		periodMenuButton.setAttribute("aria-label", this.t("actions.periodActions"));
		periodMenuButton.addEventListener("click", (event) => {
			this.openPeriodMenu(event);
		});
		const archivedLabel = right.createEl("label", {
			cls: "okr-show-archived",
		});
		const archivedCheckbox = archivedLabel.createEl("input", {
			type: "checkbox",
		});
		archivedCheckbox.checked = this.showArchived;
		archivedCheckbox.addEventListener("change", () => {
			this.showArchived = archivedCheckbox.checked;
			this.scheduleRender();
		});
		archivedLabel.append(` ${this.t("actions.showArchived")}`);
	}

	private renderSummaryBar(container: HTMLElement): void {
		const summaryBar = container.createDiv("okr-summary-bar");
		const totalObjectives = this.objectives.length;
		const totalKeyResults = [...this.krsMap.values()].reduce(
			(sum, keyResults) => sum + keyResults.length,
			0,
		);
		const averageProgress =
			totalObjectives === 0
				? 0
				: Math.round(
						this.objectives.reduce(
							(sum, objective) => sum + objective.progress,
							0,
						) / totalObjectives,
					);

		this.renderSummaryItem(
			summaryBar,
			String(totalObjectives),
			this.t("dashboard.objectives"),
		);
		summaryBar.createDiv("okr-summary-divider");
		this.renderSummaryItem(
			summaryBar,
			String(totalKeyResults),
			this.t("dashboard.keyResults"),
		);
		summaryBar.createDiv("okr-summary-divider");
		this.renderSummaryItem(
			summaryBar,
			`${averageProgress}%`,
			this.t("dashboard.averageProgress"),
			true,
		);
	}

	private renderSummaryItem(
		container: HTMLElement,
		value: string,
		label: string,
		accent = false,
	): void {
		const item = container.createDiv("okr-summary-item");
		item.createSpan({
			cls: accent ? "okr-summary-num okr-num-accent" : "okr-summary-num",
			text: value,
		});
		item.createSpan({ cls: "okr-summary-label", text: label });
	}

	private renderList(container: HTMLElement): void {
		const list = container.createDiv("okr-list");
		if (this.objectives.length === 0) {
			this.renderEmptyState(list);
			return;
		}

		for (const objective of this.objectives) {
			this.renderObjectiveCard(list, objective);
		}
	}

	private renderObjectiveCard(container: HTMLElement, obj: Objective): void {
		const card = container.createDiv("okr-obj-card");
		const deadlineState = getObjectiveDeadlineState(
			obj,
			undefined,
			this.manager.getI18n(),
		);
		if (deadlineState.tone === "overdue") {
			card.addClass("is-overdue");
		}
		card.setAttribute("data-obj-id", obj.id);

		const header = card.createDiv("okr-obj-header");
		const headerLeft = header.createDiv("okr-obj-header-left");

		const stateKey = this.getObjectiveStateKey(obj);
		if (!this.previousProgress.has(stateKey)) {
			card.addClass("is-entering");
		}
		const isCollapsed = this.collapsedObjs.has(stateKey);
		const collapseBtn = headerLeft.createEl("button", {
			cls: `okr-collapse-btn${isCollapsed ? " okr-collapsed" : ""}`,
		});
		collapseBtn.setAttribute(
			"aria-label",
			isCollapsed ? this.t("actions.expand") : this.t("actions.collapse"),
		);
		setIcon(collapseBtn, "chevron-right");
		collapseBtn.addEventListener("click", (event) => {
			event.stopPropagation();
			const willCollapse = !this.collapsedObjs.has(stateKey);
			if (willCollapse) {
				this.collapsedObjs.add(stateKey);
			} else {
				this.collapsedObjs.delete(stateKey);
			}
			krList.toggleClass("is-collapsed", willCollapse);
			collapseBtn.toggleClass("okr-collapsed", willCollapse);
			collapseBtn.setAttribute(
				"aria-label",
				willCollapse ? this.t("actions.expand") : this.t("actions.collapse"),
			);
		});

		headerLeft.createSpan({ cls: "okr-obj-id", text: obj.id });
		const title = headerLeft.createSpan({
			cls: "okr-obj-title",
			text: obj.title,
		});
		title.addEventListener("click", () => {
			void this.openFile(
				obj.filePath,
				this.t("dashboard.objectiveFileMissing"),
			);
		});

		const headerRight = header.createDiv("okr-obj-header-right");
		const health = calculateObjectiveHealth(obj);
		this.renderHealthBadge(headerRight, health);
		headerRight.createSpan({
			cls: `okr-badge okr-status-${obj.status}`,
			text: getObjectiveStatusLabel(obj.status, this.manager.getI18n()),
		});
		headerRight.createSpan({
			cls: "okr-progress-num",
			text: `${obj.progress}%`,
		});
		if (this.isCurrentPeriodWritable()) {
			const moreBtn = headerRight.createEl("button", {
				cls: "okr-btn-icon okr-more-btn",
				text: "⋯",
			});
			moreBtn.setAttribute("aria-label", this.t("actions.moreActions"));
			moreBtn.addEventListener("click", (event) => {
				event.stopPropagation();
				this.openObjectiveMenu(event, obj);
			});
		}

		this.renderProgressBar(
			card,
			stateKey,
			obj.progress,
			"okr-obj-progress-wrap",
			"okr-obj-progress-track",
			"okr-obj-progress-fill",
		);
		this.renderObjectiveDeadlineMeta(card, obj, deadlineState);

		const krList = card.createDiv("okr-kr-list");
		if (isCollapsed) {
			krList.addClass("is-collapsed");
		}

		const keyResults = this.krsMap.get(obj.id) ?? [];
		keyResults.forEach((keyResult, index) => {
			this.renderKRRow(krList, obj, keyResult, index);
		});

		if (this.isCurrentPeriodWritable()) {
			const addKrRow = krList.createDiv("okr-add-kr-row");
			const addKrBtn = addKrRow.createEl("button", {
				cls: "okr-add-kr-btn",
				text: `＋ ${this.t("actions.addKeyResult")}`,
			});
			addKrBtn.addEventListener("click", () => {
				new NewKRModal(this.app, this.manager, {
					initialPeriod: this.currentPeriod,
					initialObjectiveId: obj.id,
				}).open();
			});
		}
	}

	private renderKRRow(
		container: HTMLElement,
		objective: Objective,
		kr: KeyResult,
		index: number,
	): void {
		const row = container.createDiv("okr-kr-row");
		row.setAttribute("data-kr-id", kr.id);
		row.draggable = this.isCurrentPeriodWritable();
		row.addEventListener("click", () => {
			void this.openFile(
				kr.filePath,
				this.t("dashboard.objectiveFileMissing"),
			);
		});

		const left = row.createDiv("okr-kr-row-left");
		if (this.isCurrentPeriodWritable()) {
			const dragHandle = left.createDiv("okr-kr-drag-handle");
			dragHandle.setAttribute("aria-hidden", "true");
			setIcon(dragHandle, "grip-vertical");
		}
		left.createSpan({
			cls: `okr-kr-dot okr-conf-${kr.confidence}`,
			text: "●",
		});
		const title = left.createSpan({
			cls: "okr-kr-title",
			text: kr.title,
		});
		title.addEventListener("click", (event) => {
			event.stopPropagation();
			void this.openFile(
				kr.filePath,
				this.t("dashboard.objectiveFileMissing"),
			);
		});

		const right = row.createDiv("okr-kr-row-right");
		const objectiveKeyResults = this.krsMap.get(objective.id) ?? [];
		const normalizedWeight = getNormalizedKeyResultWeight(
			kr,
			objectiveKeyResults,
		);
		right.createSpan({
			cls: "okr-weight-badge",
			text: `${this.t("health.weightShort")} ${kr.weight} · ${normalizedWeight}%`,
		});
		this.renderHealthBadge(right, calculateKeyResultHealth(kr));
		this.renderProgressRing(right, `${kr.period}::${kr.id}`, kr.progress);
		right.createSpan({ cls: "okr-kr-pct", text: `${kr.progress}%` });

		if (this.isCurrentPeriodWritable()) {
			const checkInButton = right.createEl("button", {
				cls: "okr-checkin-btn",
				text: "↑",
			});
			checkInButton.setAttribute(
				"aria-label",
				this.t("actions.recordCheckIn"),
			);
			checkInButton.setAttribute("title", this.t("actions.recordCheckIn"));
			checkInButton.addEventListener("click", (event) => {
				event.stopPropagation();
				new CheckInModal(this.app, this.manager, {
					prefillKrId: kr.id,
					prefillPeriod: kr.period,
				}).open();
			});

			this.bindKRDragEvents(row, container, objective, kr, index);
		}
	}

	private bindKRDragEvents(
		row: HTMLElement,
		container: HTMLElement,
		objective: Objective,
		kr: KeyResult,
		index: number,
	): void {
		row.addEventListener("dragstart", (event) => {
			this.draggingKR = {
				objectiveId: objective.id,
				krId: kr.id,
			};
			row.addClass("is-dragging");
			event.dataTransfer?.setData("text/plain", kr.id);
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = "move";
			}
		});

		row.addEventListener("dragover", (event) => {
			if (
				!this.draggingKR ||
				this.draggingKR.objectiveId !== objective.id ||
				this.draggingKR.krId === kr.id
			) {
				return;
			}

			event.preventDefault();
			this.clearDropIndicators();
			row.addClass(
				this.shouldInsertAfter(row, event)
					? "is-drop-after"
					: "is-drop-before",
			);
		});

		row.addEventListener("drop", (event) => {
			if (
				!this.draggingKR ||
				this.draggingKR.objectiveId !== objective.id ||
				this.draggingKR.krId === kr.id
			) {
				return;
			}

			event.preventDefault();
			const currentKeyResults = this.krsMap.get(objective.id) ?? [];
			const sourceIndex = currentKeyResults.findIndex(
				(item) => item.id === this.draggingKR?.krId,
			);
			if (sourceIndex === -1) {
				this.cleanupDragState();
				return;
			}

			const rawTargetIndex =
				index + (this.shouldInsertAfter(row, event) ? 1 : 0);
			const targetIndex =
				sourceIndex < rawTargetIndex
					? rawTargetIndex - 1
					: rawTargetIndex;
			if (targetIndex === sourceIndex) {
				this.cleanupDragState();
				return;
			}

			const previous = [...currentKeyResults];
			const reordered = reorderKeyResultOrders(
				currentKeyResults,
				sourceIndex,
				targetIndex,
			);
			const draggedKrId = this.draggingKR.krId;
			this.krsMap.set(objective.id, reordered);
			this.moveKRRowInDom(
				container,
				draggedKrId,
				kr.id,
				this.shouldInsertAfter(row, event),
			);
			this.cleanupDragState();
			void this.manager
				.reorderKeyResult(draggedKrId, objective.period, targetIndex)
				.then(() => {
					new Notice(this.t("dashboard.progressUpdated"));
					this.scheduleRender();
				})
				.catch((error: unknown) => {
					this.krsMap.set(objective.id, previous);
					const message =
						error instanceof Error
							? error.message
							: this.t("errors.unknown");
					new Notice(
						this.t("dashboard.progressUpdateFailed", { message }),
					);
					this.scheduleRender();
				});
		});

		row.addEventListener("dragend", () => {
			this.cleanupDragState();
		});
	}

	private shouldInsertAfter(row: HTMLElement, event: DragEvent): boolean {
		const rect = row.getBoundingClientRect();
		return event.clientY >= rect.top + rect.height / 2;
	}

	private clearDropIndicators(): void {
		this.containerEl
			.querySelectorAll<HTMLElement>(
				".okr-kr-row.is-drop-before, .okr-kr-row.is-drop-after",
			)
			.forEach((element) => {
				element.removeClass("is-drop-before", "is-drop-after");
			});
	}

	private cleanupDragState(): void {
		this.draggingKR = null;
		this.clearDropIndicators();
		this.containerEl
			.querySelectorAll<HTMLElement>(".okr-kr-row.is-dragging")
			.forEach((element) => element.removeClass("is-dragging"));
	}

	private moveKRRowInDom(
		container: HTMLElement,
		draggedKrId: string,
		targetKrId: string,
		insertAfter: boolean,
	): void {
		const draggedRow = container.querySelector<HTMLElement>(
			`[data-kr-id="${draggedKrId}"]`,
		);
		const targetRow = container.querySelector<HTMLElement>(
			`[data-kr-id="${targetKrId}"]`,
		);
		if (!draggedRow || !targetRow || draggedRow === targetRow) {
			return;
		}

		if (insertAfter) {
			container.insertBefore(draggedRow, targetRow.nextSibling);
			return;
		}

		container.insertBefore(draggedRow, targetRow);
	}

	private renderProgressBar(
		container: HTMLElement,
		key: string,
		progress: number,
		wrapClass: string | undefined,
		trackClass: string,
		fillClass: string,
	): void {
		const wrap = wrapClass ? container.createDiv(wrapClass) : container;
		const track = wrap.createDiv(trackClass);
		const fill = track.createDiv(fillClass);
		this.animateProgress(key, progress, (value) =>
			fill.style.setProperty("--okr-progress", String(value / 100)),
		);
		fill.addClass(
			progress >= 80
				? "okr-prog-high"
				: progress >= 40
					? "okr-prog-medium"
					: "okr-prog-low",
		);
	}

	private renderProgressRing(
		container: HTMLElement,
		key: string,
		progress: number,
		size = 20,
		stroke = 3,
	): void {
		const radius = (size - stroke) / 2;
		const circumference = 2 * Math.PI * radius;
		const colorClass =
			progress >= 80
				? "okr-prog-high"
				: progress >= 40
					? "okr-prog-medium"
					: "okr-prog-low";

		const wrap = container.createDiv("okr-kr-ring-wrap");
		wrap.setAttribute("aria-hidden", "true");
		const svg = wrap.createSvg("svg", {
			cls: "okr-kr-ring-svg",
			attr: {
				width: size,
				height: size,
				viewBox: `0 0 ${size} ${size}`,
			},
		});
		svg.createSvg("circle", {
			cls: "okr-kr-ring-track",
			attr: {
				cx: size / 2,
				cy: size / 2,
				r: radius,
				fill: "none",
				"stroke-width": stroke,
			},
		});
		const fill = svg.createSvg("circle", {
			cls: ["okr-kr-ring-fill", colorClass],
			attr: {
				cx: size / 2,
				cy: size / 2,
				r: radius,
				fill: "none",
				"stroke-width": stroke,
				"stroke-dasharray": circumference.toFixed(2),
				"stroke-linecap": "round",
				transform: `rotate(-90 ${size / 2} ${size / 2})`,
			},
		});
		this.animateProgress(key, progress, (value) =>
			fill.setAttribute(
				"stroke-dashoffset",
				(circumference * (1 - value / 100)).toFixed(2),
			),
		);
	}

	private renderEmptyState(container: HTMLElement): void {
		const empty = container.createDiv("okr-empty-state");
		empty.createDiv({ cls: "okr-empty-icon", text: "◎" });
		empty.createDiv({
			cls: "okr-empty-text",
			text: this.t("dashboard.currentPeriodHasNoObjectives"),
		});
		if (!this.isCurrentPeriodWritable()) {
			return;
		}
		const button = empty.createEl("button", {
			cls: "okr-empty-btn",
			text: `＋ ${this.t("actions.newObjective")}`,
		});
		button.addEventListener("click", () => this.openNewObjectiveModal());
		const templateButton = empty.createEl("button", {
			cls: "okr-empty-btn",
			text: this.t("actions.createFromTemplate"),
		});
		templateButton.addEventListener("click", () =>
			this.openPeriodTemplatesModal(this.currentPeriod),
		);
	}

	private renderFooter(container: HTMLElement): void {
		if (!this.isCurrentPeriodWritable()) {
			return;
		}
		const footer = container.createDiv("okr-footer");
		const button = footer.createEl("button", {
			cls: "okr-btn-primary okr-add-obj-btn",
			text: `＋ ${this.t("actions.newObjective")}`,
		});
		button.addEventListener("click", () => this.openNewObjectiveModal());
	}

	private renderErrorState(container: HTMLElement, message: string): void {
		const empty = container.createDiv("okr-empty-state");
		empty.createDiv({ cls: "okr-empty-icon", text: "!" });
		empty.createDiv({
			cls: "okr-empty-text",
			text: message,
			attr: { role: "alert" },
		});
	}

	private openNewObjectiveModal(): void {
		new NewObjectiveModal(this.app, this.manager, undefined, this.currentPeriod || undefined).open();
	}

	private openPeriodTemplatesModal(initialPeriod?: string): void {
		new PeriodTemplatesModal(
			this.app,
			this.manager,
			(targetPeriod) => {
				if (targetPeriod) {
					this.currentPeriod = targetPeriod;
				}
				this.scheduleRender();
			},
			initialPeriod,
		).open();
	}

	private renderOverdueReminder(container: HTMLElement): void {
		const overdueObjectives = this.objectives.filter(
			(objective) =>
				getObjectiveDeadlineState(
					objective,
					undefined,
					this.manager.getI18n(),
				).tone === "overdue",
		);
		if (overdueObjectives.length === 0) {
			return;
		}

		const reminder = container.createDiv(
			"okr-deadline-reminder okr-deadline-reminder-overdue",
		);
		const titles = overdueObjectives
			.slice(0, 3)
			.map((objective) => objective.id)
			.join("、");
		const localizedTitles = titles
			? this.t("dashboard.overdueReminderTitles", { titles })
			: "";
		const localizedSuffix =
			overdueObjectives.length > 3
				? this.t("dashboard.overdueReminderSuffix")
				: "";
		reminder.createSpan({
			text: this.t("dashboard.overdueReminder", {
				count: overdueObjectives.length,
				titles: localizedTitles,
				suffix: localizedSuffix,
			}),
		});
	}

	private renderObjectiveDeadlineMeta(
		container: HTMLElement,
		objective: Objective,
		deadlineState: ReturnType<typeof getObjectiveDeadlineState>,
	): void {
		const meta = container.createDiv("okr-obj-meta");
		meta.createSpan({
			cls: "okr-obj-deadline-text",
			text: deadlineState.helpText ?? deadlineState.label,
		});
		if (deadlineState.tone !== "normal") {
			meta.createSpan({
				cls: `okr-badge okr-deadline-badge okr-deadline-${deadlineState.tone}`,
				text: deadlineState.label,
			});
		}
		if (deadlineState.showPostponeAction && this.isCurrentPeriodWritable()) {
			const postponeButton = meta.createEl("button", {
				cls: "okr-row-action-btn okr-row-action-quiet",
				text: this.t("actions.postpone"),
			});
			postponeButton.addEventListener("click", (event) => {
				event.stopPropagation();
				this.openPostponeObjectiveModal(objective);
			});
		}
	}

	private openObjectiveMenu(event: MouseEvent, objective: Objective): void {
		const menu = new Menu();
		menu.addItem((item) =>
			item.setTitle(this.t("actions.openDetails")).onClick(() => {
				void this.openFile(
					objective.filePath,
					this.t("dashboard.objectiveFileMissing"),
				);
			}),
		);
		if (
			getObjectiveDeadlineState(
				objective,
				undefined,
				this.manager.getI18n(),
			).showPostponeAction
		) {
			menu.addItem((item) =>
				item.setTitle(this.t("actions.postponeDueDate")).onClick(() => {
					this.openPostponeObjectiveModal(objective);
				}),
			);
		}
		menu.addItem((item) =>
			item.setTitle(this.t("actions.editObjective")).onClick(() => {
				new EditObjectiveModal(this.app, this.manager, objective).open();
			}),
		);
		menu.addItem((item) =>
			item.setTitle(this.t("actions.delete")).onClick(() => {
				new ConfirmModal(this.app, {
					title: `${this.t("actions.delete")} ${objective.id}`,
					message: this.t("detail.deleteObjectiveConfirm", {
						title: objective.title,
					}),
					confirmText: this.t("actions.delete"),
					errorNotice: this.t("detail.deleteObjectiveFailed", {
						title: objective.title,
					}),
					onConfirm: async () => {
						await this.manager.deleteObjective(
							objective.id,
							objective.period,
							true,
						);
						new Notice(
							this.t("detail.deleteObjectiveSuccess", {
								title: objective.title,
							}),
						);
						this.scheduleRender();
					},
				}).open();
			}),
		);
		menu.showAtMouseEvent(event);
	}

	private async openFile(
		filePath: string,
		missingMessage: string,
	): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) {
			new Notice(missingMessage);
			this.scheduleRender();
			return;
		}

		await this.app.workspace.getLeaf().openFile(file);
	}

	refresh(): void {
		this.scheduleRender();
	}

	private openPostponeObjectiveModal(objective: Objective): void {
		new PostponeObjectiveModal(this.app, this.manager, objective).open();
	}

	private openPeriodMenu(event: MouseEvent): void {
		const menu = new Menu();
		const info = this.currentPeriodInfo;
		if (info?.status === "open") {
			menu.addItem((item) =>
				item.setTitle(this.t("actions.closePeriod")).onClick(() => {
					new ClosePeriodModal(
						this.app,
						this.manager,
						info.period,
						() => this.scheduleRender(),
					).open();
				}),
			);
		}
		if (info?.status === "closed") {
			menu.addItem((item) =>
				item.setTitle(this.t("actions.reopenPeriod")).onClick(() => {
					void this.runPeriodAction(
						() => this.manager.reopenPeriod(info.period),
						this.t("notices.periodReopened", { period: info.period }),
					);
				}),
			);
			menu.addItem((item) =>
				item.setTitle(this.t("actions.archivePeriod")).onClick(() => {
					new ConfirmModal(this.app, {
						title: this.t("actions.archivePeriod"),
						message: this.t("modals.archivePeriod.confirm", {
							period: info.period,
						}),
						confirmText: this.t("actions.archivePeriod"),
						onConfirm: () =>
							this.runPeriodAction(
								() => this.manager.archivePeriod(info.period),
								this.t("notices.periodArchived", { period: info.period }),
							),
					}).open();
				}),
			);
		}
		if (info?.status === "archived") {
			menu.addItem((item) =>
				item.setTitle(this.t("actions.unarchivePeriod")).onClick(() => {
					void this.runPeriodAction(
						() => this.manager.unarchivePeriod(info.period),
						this.t("notices.periodUnarchived", { period: info.period }),
					);
				}),
			);
		}
		if (info && info.status !== "archived" && this.objectives.length > 0) {
			menu.addItem((item) =>
				item.setTitle(this.t("actions.saveTemplate")).onClick(() => {
					new SavePeriodTemplateModal(
						this.app,
						this.manager,
						info.period,
					).open();
				}),
			);
		}
		menu.addItem((item) =>
			item.setTitle(this.t("actions.periodReviews")).onClick(() => {
				new PeriodReviewsModal(
					this.app,
					this.manager,
					this.currentPeriod,
					() => this.scheduleRender(),
				).open();
			}),
		);
		menu.addItem((item) =>
			item.setTitle(this.t("actions.manageTemplates")).onClick(() => {
				this.openPeriodTemplatesModal();
			}),
		);
		menu.showAtMouseEvent(event);
	}

	private async runPeriodAction(
		action: () => Promise<void>,
		successMessage: string,
	): Promise<void> {
		try {
			await action();
			new Notice(successMessage);
			this.scheduleRender();
		} catch (error) {
			new Notice(
				error instanceof Error ? error.message : this.t("errors.unknown"),
			);
		}
	}

	private isCurrentPeriodWritable(): boolean {
		// With no period selected, nothing is closed or archived, so users must
		// still be able to create the first Objective, which creates its period.
		return !this.currentPeriod || this.currentPeriodInfo?.status === "open";
	}

	private getObjectiveStateKey(objective: Objective): string {
		return `${objective.period}::${objective.id}`;
	}

	private renderHealthBadge(
		container: HTMLElement,
		health: ReturnType<typeof calculateKeyResultHealth>,
	): void {
		const score = health.score == null ? "—" : String(health.score);
		const badge = container.createSpan({
			cls: `okr-health-badge okr-health-${health.status}`,
			text: `${this.t(`health.status.${health.status}`)} ${score}`,
		});
		const reasons = health.reasons.map((reason) =>
			this.t(`health.reason.${reason}`),
		);
		badge.setAttribute(
			"title",
			reasons.length > 0
				? reasons.join(this.t("common.listSeparator"))
				: this.t("health.noRiskSignals"),
		);
	}

	private t(key: string, values?: Record<string, string | number>): string {
		return this.manager.getI18n().t(key, values);
	}
}
