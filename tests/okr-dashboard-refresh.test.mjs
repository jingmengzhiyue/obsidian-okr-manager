import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runtime, createVault } from "./helpers/runtime.mjs";

const objective = { periodType: "quarter", title: "Plan", description: "", owner: "", status: "active", created: "2098-01-01", due: "2099-12-31" };
const draft = (title) => ({ title, description: "", owner: "", unit: "number", weight: 1, current: 1, target: 10, confidence: "high", due: "2099-12-31" });

async function setup(...periods) {
	const vault = createVault();
	const manager = new runtime.OKRManager(vault.app, { ...runtime.DEFAULT_SETTINGS });
	await vault.app.vault.createFolder("OKR");
	for (const period of periods) {
		await manager.createObjective({ ...objective, period }, [draft("A"), draft("B"), draft("C")]);
	}
	const view = new runtime.DashboardView({ app: vault.app }, manager);
	view.scheduleRender = () => {};
	const find = (selector) => view.contentEl.querySelectorAll(selector);
	return { ...vault, manager, view, find };
}

function delayFirstCall(target, method) {
	const original = target[method].bind(target);
	let release;
	const gate = new Promise((resolve) => { release = resolve; });
	let calls = 0;
	target[method] = async (...args) => {
		if (++calls === 1) await gate;
		return original(...args);
	};
	return release;
}

test("overlapping refreshes draw the dashboard once", async () => {
	const { manager, view, find } = await setup("2099-Q1");
	const release = delayFirstCall(manager, "getObjectiveSummaries");
	const slow = view.render();
	const fast = view.render();
	await fast;
	release();
	await slow;
	assert.equal(find(".okr-toolbar").length, 1);
	assert.equal(find(".okr-obj-card").length, 1);
});

test("a stale refresh cannot replace the newly selected period", async () => {
	const { manager, view, find } = await setup("2099-Q1", "2099-Q2");
	await view.render();
	const release = delayFirstCall(manager, "getObjectiveSummaries");
	const stale = view.render();
	view.currentPeriod = "2099-Q1";
	await view.render();
	release();
	await stale;
	assert.equal(view.currentPeriod, "2099-Q1");
	assert.equal(view.objectives[0].period, "2099-Q1");
	assert.equal(find(".okr-toolbar").length, 1);
});

test("closing the view cancels a pending refresh", async () => {
	const { manager, view, find } = await setup("2099-Q1");
	const release = delayFirstCall(manager, "getObjectiveSummaries");
	const pending = view.render();
	await view.onClose();
	release();
	await pending;
	assert.equal(find(".okr-toolbar").length, 0);
});

test("a refresh keeps old content visible until new data is ready", async () => {
	const { manager, view, find } = await setup("2099-Q1");
	await view.render();
	const release = delayFirstCall(manager, "getObjectiveSummaries");
	const pending = view.render();
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(find(".okr-obj-card").length, 1);
	release();
	await pending;
});

test("a refresh keeps scroll position, but another period starts at the top", async () => {
	const { view, find } = await setup("2099-Q1", "2099-Q2");
	await view.render();
	find(".okr-list")[0].scrollTop = 240;
	await view.render();
	assert.equal(find(".okr-list")[0].scrollTop, 240);
	view.currentPeriod = "2099-Q1";
	await view.render();
	assert.equal(find(".okr-list")[0].scrollTop, 0);
});

test("a refresh returns focus to the matching control", async () => {
	const { view, find } = await setup("2099-Q1");
	await view.render();
	find(".okr-checkin-btn")[1].focus();
	await view.render();
	// Compare by identity: a failing assert.equal would print the whole DOM tree.
	assert.ok(view.contentEl.ownerDocument.activeElement === find(".okr-checkin-btn")[1]);
});

test("a refresh does not take focus from outside the dashboard", async () => {
	const { view } = await setup("2099-Q1");
	await view.render();
	const outside = {};
	view.contentEl.ownerDocument.activeElement = outside;
	await view.render();
	assert.equal(view.contentEl.ownerDocument.activeElement, outside);
});

test("cards fade in only when they first appear", async () => {
	const { manager, view, find } = await setup("2099-Q1");
	await view.render();
	assert.equal(find(".okr-obj-card")[0].hasClass("is-entering"), true);
	await manager.createObjective({ ...objective, period: "2099-Q1" });
	await view.render();
	assert.deepEqual(find(".okr-obj-card").map((card) => card.hasClass("is-entering")), [false, true]);
});

test("progress bars and rings start from the previous value before moving to the new one", async () => {
	const { manager, view, find } = await setup("2099-Q1");
	await view.render();
	assert.equal(find(".okr-obj-progress-fill")[0].styles["--okr-progress"], "0.1");
	const oldOffset = find(".okr-kr-ring-fill")[0]["stroke-dashoffset"];
	await manager.recordCheckIn({ krId: "O1-KR1", period: "2099-Q1", date: "2099-01-01", current: 10, progress: 100, note: "", blocker: "" });

	// The browser only runs a transition if the old value is laid out first.
	let atLayout;
	Object.defineProperty(view.contentEl, "offsetWidth", { get() {
		atLayout = [find(".okr-obj-progress-fill")[0].styles["--okr-progress"], find(".okr-kr-ring-fill")[0]["stroke-dashoffset"]];
		return 1;
	} });
	await view.render();
	assert.deepEqual(atLayout, ["0.1", oldOffset]);
	assert.equal(find(".okr-obj-progress-fill")[0].styles["--okr-progress"], "0.4");
	assert.equal(find(".okr-kr-ring-fill")[0]["stroke-dashoffset"], "0.00");
});

test("a damaged Objective leaves the period selector usable", async () => {
	const { contents, manager, view, find } = await setup("2099-Q1", "2099-Q2");
	const path = "OKR/2099-Q2/O1.md";
	contents.set(path, contents.get(path).replace("okr-period: 2099-Q2", "okr-period: 2098-Q1"));
	manager.clearAllCache();
	await view.render();
	assert.deepEqual(find(".okr-period-select")[0].children.map((option) => option.value).length, 2);
	assert.match(find(".okr-empty-text")[0].text, /OKR\/2099-Q2\/O1\.md/);
	assert.equal(find(".okr-empty-btn").length, 0);

	view.currentPeriod = "2099-Q1";
	await view.render();
	assert.equal(find(".okr-obj-card").length, 1);
});

test("damaged period metadata only affects its own period", async () => {
	const { app, manager, view, find } = await setup("2099-Q1", "2099-Q2");
	await app.vault.create("OKR/2099-Q1/_period.md", "---\nokr-type: broken\n---\n");
	manager.clearAllCache();
	await view.render();
	assert.equal(find(".okr-obj-card").length, 1);
	assert.equal(find(".okr-period-select")[0].children.length, 2);

	view.currentPeriod = "2099-Q1";
	await view.render();
	assert.match(find(".okr-empty-text")[0].text, /_period\.md/);
	assert.equal(find(".okr-period-select").length, 1);
});

test("the dragged row stays translucent while drop indicators move", async () => {
	const { view, find } = await setup("2099-Q1");
	await view.render();
	const rows = find(".okr-kr-row");
	rows.forEach((row) => { row.getBoundingClientRect = () => ({ top: 0, height: 10 }); });
	// The adapter has no compound selectors; return the rows and let removal decide.
	view.containerEl.querySelectorAll = () => rows;
	const event = { preventDefault() {}, clientY: 9, dataTransfer: { setData() {} } };
	rows[0].events.dragstart[0](event);
	rows[1].events.dragover[0](event);
	rows[2].events.dragover[0](event);
	assert.equal(rows[0].hasClass("is-dragging"), true);
	assert.equal(rows[1].hasClass("is-drop-after"), false);
	assert.equal(rows[2].hasClass("is-drop-after"), true);
	rows[0].events.dragend[0](event);
	assert.equal(rows.some((row) => row.hasClass("is-dragging") || row.hasClass("is-drop-after")), false);
});

test("the collapse arrow points down when open and right when collapsed", () => {
	const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
	const open = css.match(/\.okr-collapse-btn \{([^}]*)\}/)[1];
	const collapsed = css.match(/\.okr-collapse-btn\.okr-collapsed \{([^}]*)\}/)[1];
	assert.match(open, /transform: rotate\(90deg\)/);
	assert.match(collapsed, /transform: none/);
});

test("switching periods during a load is not undone before the next refresh starts", async () => {
	const { manager, view } = await setup("2099-Q1", "2099-Q2");
	await view.render();
	const release = delayFirstCall(manager, "getObjectiveSummaries");
	const pending = view.render();
	// The selector changes the period first; its own refresh is still debounced.
	view.currentPeriod = "2099-Q1";
	release();
	await pending;
	assert.equal(view.currentPeriod, "2099-Q1");
});

test("cards keep their height so a long list scrolls instead of squashing them", () => {
	const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
	assert.match(css.match(/\.okr-obj-card \{([^}]*)\}/)[1], /flex-shrink: 0/);
});
