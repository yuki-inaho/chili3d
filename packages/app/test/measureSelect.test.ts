// Part of the Chili3d Project, under the AGPL-3.0 License.
// See LICENSE file in the project root for full license information.

import {
    type AsyncController,
    BoundingBox,
    Combobox,
    type HtmlTextOptions,
    type I18nKeys,
    type IApplication,
    type IDisposable,
    type IDocument,
    type ISelection,
    type IView,
    type IVisual,
    Matrix4,
    ShapeTypes,
    type VisualShapeData,
    XYZ,
    type XYZLike,
} from "@chili3d/core";
import { afterEach, describe, expect, test } from "@rstest/core";
import { SelectMeasure } from "../src/commands/measure/select";

interface ExpectedMeasureSelectionItem {
    readonly id: number;
    readonly type: "edge" | "face" | "solid";
    readonly value: number;
    readonly displayValue: string;
    readonly ownerId: string;
    readonly ownerName: string;
    readonly ownerPath: string[];
    readonly indexes: number[];
    readonly point?: { readonly x: number; readonly y: number; readonly z: number };
    readonly start?: { readonly x: number; readonly y: number; readonly z: number };
    readonly end?: { readonly x: number; readonly y: number; readonly z: number };
    readonly midpoint?: { readonly x: number; readonly y: number; readonly z: number };
}

interface ExpectedMeasureCommand {
    readonly measureItems: readonly ExpectedMeasureSelectionItem[];
}

interface RunningMeasureCommand {
    readonly command: SelectMeasure;
    readonly root: HTMLDivElement;
    finish(): Promise<void>;
}

const runningCommands: RunningMeasureCommand[] = [];

afterEach(async () => {
    while (runningCommands.length > 0) {
        await runningCommands.pop()?.finish();
    }
    document.body.replaceChildren();
});

describe("SelectMeasure measure metadata", () => {
    test("TEST-MSM-001 stores owner metadata for measured edge while command is active", async () => {
        const running = await startMeasureCommandWithEdgeSelection();

        try {
            const items = measureCommand(running.command).measureItems;

            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({
                id: 1,
                type: "edge",
                value: 42.5,
                displayValue: "42.50",
                ownerId: "node-edge-1",
                ownerName: "Measured edge node",
                ownerPath: ["Root assembly", "Measured edge node"],
                indexes: [3, 7],
                point: { x: 10, y: 20, z: 30 },
                start: { x: 1, y: 2, z: 3 },
                end: { x: 4, y: 6, z: 8 },
                midpoint: { x: 2.5, y: 4, z: 5.5 },
            });
        } finally {
            await running.finish();
        }
    });

    test("TEST-MSM-002 writes owner metadata to measure sum item dataset", async () => {
        const running = await startMeasureCommandWithEdgeSelection();

        try {
            const item = running.root.querySelector("li");

            expect(item).not.toBeNull();
            expect(item?.textContent).toBe("42.50");
            expect(item?.dataset).toMatchObject({
                measureId: "1",
                measureType: "edge",
                value: "42.5",
                displayValue: "42.50",
                ownerId: "node-edge-1",
                ownerName: "Measured edge node",
                ownerPath: JSON.stringify(["Root assembly", "Measured edge node"]),
                indexes: JSON.stringify([3, 7]),
            });
        } finally {
            await running.finish();
        }
    });

    test("TEST-MSM-003 clears measure metadata after command finishes", async () => {
        const running = await startMeasureCommandWithEdgeSelection();

        await running.finish();

        expect(measureCommand(running.command).measureItems).toHaveLength(0);
    });

    test("TEST-MSM-004 resets measure metadata when measurement category changes", async () => {
        const running = await startMeasureCommandWithEdgeSelection();

        try {
            expect(measureCommand(running.command).measureItems).toHaveLength(1);
            expect(running.root.querySelector("li")).not.toBeNull();

            running.command.category.selectedIndex = 1;

            expect(measureCommand(running.command).measureItems).toHaveLength(0);
            expect(running.root.querySelector("li")).toBeNull();
        } finally {
            await running.finish();
        }
    });

    test("TEST-MSM-005 stores owner metadata for measured face", async () => {
        const running = await startMeasureCommandWithSelection(createFaceVisualShapeData(), 1);

        try {
            expectMeasureMetadata(running, {
                type: "face",
                value: 24.75,
                displayValue: "24.75",
                ownerId: "node-face-1",
                ownerName: "Measured face node",
                ownerPath: ["Root assembly", "Measured face node"],
                indexes: [11],
            });
        } finally {
            await running.finish();
        }
    });

    test("TEST-MSM-006 stores owner metadata for measured solid", async () => {
        const running = await startMeasureCommandWithSelection(createSolidVisualShapeData(), 2);

        try {
            expectMeasureMetadata(running, {
                type: "solid",
                value: 128.25,
                displayValue: "128.25",
                ownerId: "node-solid-1",
                ownerName: "Measured solid node",
                ownerPath: ["Root assembly", "Measured solid node"],
                indexes: [19],
            });
        } finally {
            await running.finish();
        }
    });
});

function measureCommand(command: SelectMeasure): SelectMeasure & ExpectedMeasureCommand {
    return command as SelectMeasure & ExpectedMeasureCommand;
}

async function startMeasureCommandWithEdgeSelection(): Promise<RunningMeasureCommand> {
    return startMeasureCommandWithSelection(createEdgeVisualShapeData(), 0);
}

async function startMeasureCommandWithSelection(
    shape: VisualShapeData,
    categoryIndex: number,
): Promise<RunningMeasureCommand> {
    const root = document.createElement("div");
    document.body.append(root);

    let pickCallCount = 0;
    let finishSecondPick: (() => void) | undefined;
    let secondPickStarted: (() => void) | undefined;
    let finished = false;

    const secondPickPromise = new Promise<void>((resolve) => {
        secondPickStarted = resolve;
    });

    const selection = {
        shapeType: undefined,
        shapeFilter: undefined,
        nodeFilter: undefined,
        clearSelection: () => {},
        getSelectedNodes: () => [],
        setSelection: () => 0,
        pickNode: async (_prompt: string, _controller: AsyncController, _multiMode: boolean) => [],
        pickAsync: async () => {},
        pickShape: async (
            _prompt: string,
            controller: AsyncController,
            _multiMode: boolean,
        ): Promise<VisualShapeData[]> => {
            pickCallCount++;
            if (pickCallCount === 1) {
                controller.success();
                return [shape];
            }

            secondPickStarted?.();
            if (!finished) {
                await new Promise<void>((resolve) => {
                    finishSecondPick = resolve;
                    controller.onCancelled(() => resolve());
                });
            }
            controller.cancel();
            return [];
        },
        dispose: () => {},
    } as unknown as ISelection;

    const visual = {
        context: {
            displayMesh: () => 1,
            removeMesh: () => {},
            dispose: () => {},
        },
        highlighter: {
            clear: () => {},
        },
        dispose: () => {},
    } as unknown as IVisual;

    const app = {
        activeView: undefined,
        executingCommand: undefined,
    } as IApplication;

    const cadDocument = {
        application: app,
        selection,
        visual,
    } as IDocument;

    const activeView = {
        document: cadDocument,
        dom: root,
        htmlText: (_text: string, _point: XYZLike, options?: HtmlTextOptions) =>
            ({
                dispose: () => {
                    options?.onDispose?.();
                },
            }) as IDisposable,
        dispose: () => {},
    } as unknown as IView;

    app.activeView = activeView;

    const command = new SelectMeasure();
    command.category = createMeasureCategory(categoryIndex);
    const executePromise = command.execute(app);

    await Promise.race([
        secondPickPromise,
        executePromise.then(() => {
            throw new Error("SelectMeasure finished before the second pickShape call");
        }),
    ]);

    const running = {
        command,
        root,
        finish: async () => {
            if (finished) return;
            finished = true;
            finishSecondPick?.();
            await executePromise;
        },
    };

    runningCommands.push(running);
    return running;
}

function createMeasureCategory(selectedIndex: number) {
    const category = new Combobox<I18nKeys>();
    category.items.push("common.length", "common.area", "common.volume");
    category.selectedIndex = selectedIndex;
    return category;
}

function expectMeasureMetadata(
    running: RunningMeasureCommand,
    expected: {
        readonly type: "edge" | "face" | "solid";
        readonly value: number;
        readonly displayValue: string;
        readonly ownerId: string;
        readonly ownerName: string;
        readonly ownerPath: string[];
        readonly indexes: number[];
    },
) {
    const items = measureCommand(running.command).measureItems;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject(expected);

    const li = running.root.querySelector("li");
    expect(li).not.toBeNull();
    expect(li?.textContent).toBe(expected.displayValue);
    expect(li?.dataset).toMatchObject({
        measureId: "1",
        measureType: expected.type,
        value: String(expected.value),
        displayValue: expected.displayValue,
        ownerId: expected.ownerId,
        ownerName: expected.ownerName,
        ownerPath: JSON.stringify(expected.ownerPath),
        indexes: JSON.stringify(expected.indexes),
    });
}

function createEdgeVisualShapeData(): VisualShapeData {
    const start = new XYZ({ x: 1, y: 2, z: 3 });
    const end = new XYZ({ x: 4, y: 6, z: 8 });
    const edgeMesh = {};
    const transformedEdge = {
        curve: {
            startPoint: () => start,
            endPoint: () => end,
        },
        length: () => 42.5,
        mesh: {
            edges: edgeMesh,
        },
        dispose: () => {},
    };
    const edge = {
        shapeType: ShapeTypes.edge,
        transformedMul: () => transformedEdge,
    };
    return createVisualShapeData(edge, {
        ownerId: "node-edge-1",
        ownerName: "Measured edge node",
        indexes: [3, 7],
        point: new XYZ({ x: 10, y: 20, z: 30 }),
    });
}

function createFaceVisualShapeData(): VisualShapeData {
    const face = {
        shapeType: ShapeTypes.face,
        outerWire: () => ({
            mesh: {
                edges: {
                    position: new Float32Array([0, 0, 0, 6, 0, 0, 0, 3, 0]),
                },
            },
            dispose: () => {},
        }),
        area: () => 24.75,
    };

    return createVisualShapeData(face, {
        ownerId: "node-face-1",
        ownerName: "Measured face node",
        indexes: [11],
    });
}

function createSolidVisualShapeData(): VisualShapeData {
    const solid = {
        shapeType: ShapeTypes.solid,
        mesh: {
            edges: {
                position: new Float32Array([0, 0, 0, 2, 0, 0, 2, 2, 2]),
            },
        },
        volume: () => 128.25,
    };

    return createVisualShapeData(solid, {
        ownerId: "node-solid-1",
        ownerName: "Measured solid node",
        indexes: [19],
        boundingBox: new BoundingBox(new XYZ({ x: 0, y: 0, z: 0 }), new XYZ({ x: 4, y: 6, z: 8 })),
    });
}

function createVisualShapeData(
    shape: unknown,
    options: {
        readonly ownerId: string;
        readonly ownerName: string;
        readonly indexes: number[];
        readonly point?: XYZ;
        readonly boundingBox?: BoundingBox;
    },
): VisualShapeData {
    const transform = Matrix4.identity();
    const rootNode = {
        id: "node-root",
        name: "Root assembly",
        parent: undefined,
    };
    const node = {
        id: options.ownerId,
        name: options.ownerName,
        parent: rootNode,
    };

    return {
        shape,
        owner: {
            node,
            transform,
            worldTransform: () => transform,
            boundingBox: () => options.boundingBox,
            dispose: () => {},
            locked: false,
            visible: true,
        },
        transform,
        point: options.point,
        indexes: options.indexes,
    } as unknown as VisualShapeData;
}
