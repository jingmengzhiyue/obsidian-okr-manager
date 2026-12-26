import test from "node:test";
import assert from "node:assert/strict";
import { runtime, createVault } from "./helpers/runtime.mjs";

// Far-future periods can never equal the calendar default used by the modal.
const TARGET_PERIOD = "2099-Q2";

async function setup() {
	const vault = createVault();
	const manager = new runtime.OKRManager(vault.app, { ...runtime.DEFAULT_SETTINGS });
	await vault.app.vault.createFolder("OKR");
	const view = new runtime.DashboardView({ app: vault.app }, manager);
	view.scheduleRender = () => {};
	return { ...vault, manager, view };
}

async function saveTemplate(manager, name, period, periodType) {
	await manager.createObjective({
		period, periodType, title: name, description: "", owner: "",
		status: "active", created: "2098-01-01", due: "2098-01-31",
	});
	await manager.savePeriodTemplate({
		name, sourcePeriod: period, selections: [{ objectiveId: "O1", keyResultIds: [] }],
	});
}

const templateButton = (view) =>
	view.contentEl.querySelectorAll(".okr-empty-btn").find((button) => /template|模板/.test(button.text));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("an empty open period creates objectives from a template in the viewed period", async () => {
	const { app, manager, view } = await setup();
	await saveTemplate(manager, "Quarter plan", "2098-Q1", "quarter");
	await app.vault.createFolder(`OKR/${TARGET_PERIOD}`);
	await view.render();

	const button = templateButton(view);
	assert.ok(button, "empty period offers a template button");
	button.events.click[0]();
	await settle();
	const modal = runtime.Modal.instances.at(-1);
	assert.equal(modal.contentEl.querySelector("input").value, TARGET_PERIOD);

	modal.contentEl.querySelector(".okr-btn-confirm").events.click[0]();
	await settle();
	assert.deepEqual(
		(await manager.getObjectives(TARGET_PERIOD)).map((objective) => objective.title),
		["Quarter plan"],
	);
});

test("templates of another period type keep their own calendar default", async () => {
	const { app, manager, view } = await setup();
	await saveTemplate(manager, "Month plan", "2098-01", "month");
	await app.vault.createFolder(`OKR/${TARGET_PERIOD}`);
	await view.render();

	const button = templateButton(view);
	assert.ok(button, "empty period offers a template button");
	button.events.click[0]();
	await settle();
	assert.equal(
		runtime.Modal.instances.at(-1).contentEl.querySelector("input").value,
		manager.getParser().getCurrentPeriod("month"),
	);
});

test("a closed empty period does not offer templates", async () => {
	const { app, manager, view } = await setup();
	await app.vault.createFolder(`OKR/${TARGET_PERIOD}`);
	const info = await manager.getPeriodInfo(TARGET_PERIOD);
	manager.getPeriodInfo = async () => ({ ...info, status: "closed" });
	await view.render();
	assert.ok(view.contentEl.querySelector(".okr-empty-state"));
	assert.equal(templateButton(view), undefined);
});

test("a vault without periods offers both ways to create the first objective", async () => {
	const { manager, view } = await setup();
	await view.render();
	const [newObjective, fromTemplate] = view.contentEl.querySelectorAll(".okr-empty-btn");
	assert.ok(newObjective, "first run offers a new objective button");
	assert.ok(fromTemplate, "first run offers a template button");

	const currentPeriod = manager.getParser().getCurrentPeriod("quarter");
	newObjective.events.click[0]();
	const inputs = runtime.Modal.instances.at(-1).contentEl.querySelectorAll("input");
	assert.equal(inputs[0].value, currentPeriod);
});
