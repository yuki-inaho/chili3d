// Part of the Chili3d Project, under the AGPL-3.0 License.
// See LICENSE file in the project root for full license information.

import {
    AsyncController,
    BoundingBox,
    CancelableCommand,
    Combobox,
    command,
    type I18nKeys,
    type IDisposable,
    type IEdge,
    type IFace,
    type INode,
    type ISolid,
    Localize,
    property,
    SelectShapeStep,
    type ShapeType,
    ShapeTypes,
    VisualConfig,
    type VisualShapeData,
    type XYZLike,
} from "@chili3d/core";
import { div, h1, h2, span, ul } from "@chili3d/element";
import style from "./select.module.css";

export type MeasureSelectionType = "edge" | "face" | "solid";

export interface MeasureSelectionPoint {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export interface MeasureSelectionItem {
    readonly id: number;
    readonly type: MeasureSelectionType;
    readonly value: number;
    readonly displayValue: string;
    readonly ownerId: string;
    readonly ownerName: string;
    readonly ownerPath: string[];
    readonly indexes: number[];
    readonly point?: MeasureSelectionPoint;
    readonly start?: MeasureSelectionPoint;
    readonly end?: MeasureSelectionPoint;
    readonly midpoint?: MeasureSelectionPoint;
}

@command({
    key: "measure.select",
    icon: "icon-measureSelect",
})
export class SelectMeasure extends CancelableCommand {
    #isChangedType = false;
    readonly #measureItems: MeasureSelectionItem[] = [];
    #sum = 0;
    #sumUI?: {
        container: HTMLDivElement;
        header: HTMLHeadingElement;
        list: HTMLUListElement;
        value: HTMLSpanElement;
    };
    readonly #disposeSet: Set<IDisposable> = new Set();

    public get measureItems(): readonly MeasureSelectionItem[] {
        return this.#measureItems.map((item) => ({
            ...item,
            ownerPath: [...item.ownerPath],
            indexes: [...item.indexes],
        }));
    }

    #category?: Combobox<I18nKeys>;
    @property("common.type")
    public get category(): Combobox<I18nKeys> {
        if (!this.#category) {
            this.#category = this.initCombobox();
        }
        return this.#category;
    }
    public set category(value: Combobox<I18nKeys>) {
        this.#category?.clearPropertyChanged();
        this.#category = value;
        this.#category.onPropertyChanged(this.onTypeChange);
    }

    private initCombobox() {
        const box = new Combobox<I18nKeys>();
        box.items.push("common.length", "common.area", "common.volume");
        box.onPropertyChanged(this.onTypeChange);
        return box;
    }

    private readonly onTypeChange = () => {
        this.#isChangedType = true;
        this.controller?.cancel();
        this.#sumUI?.container.remove();
        this.#sumUI = undefined;
        this.#disposeSet.forEach((d) => {
            d.dispose();
        });
        this.#disposeSet.clear();
        this.#sum = 0;
        this.clearMeasureItems();
    };

    private initSumUI() {
        if (this.#sumUI) {
            this.#sumUI.container.remove();
        }
        const category = this.#category?.selectedItem;
        if (!category) return;

        this.#sumUI = {
            container: div({
                className: style.selectSum,
            }),
            header: h1({ textContent: new Localize(category) }),
            list: ul(),
            value: span({
                textContent: "0.00",
            }),
        };
        this.#sumUI.container.append(this.#sumUI.header, this.#sumUI.list, h2(this.#sumUI.value));

        this.application.activeView?.dom?.append(this.#sumUI.container);
    }

    private createMeasureItem(
        data: VisualShapeData,
        type: MeasureSelectionType,
        value: number,
        options?: {
            start?: XYZLike;
            end?: XYZLike;
            midpoint?: XYZLike;
        },
    ): MeasureSelectionItem {
        const item: MeasureSelectionItem = {
            id: this.#measureItems.length + 1,
            type,
            value,
            displayValue: value.toFixed(2),
            ownerId: data.owner.node.id,
            ownerName: data.owner.node.name,
            ownerPath: this.ownerPathOf(data.owner.node),
            indexes: [...data.indexes],
            point: data.point ? this.pointOf(data.point) : undefined,
            start: options?.start ? this.pointOf(options.start) : undefined,
            end: options?.end ? this.pointOf(options.end) : undefined,
            midpoint: options?.midpoint ? this.pointOf(options.midpoint) : undefined,
        };
        this.#measureItems.push(item);
        return item;
    }

    private ownerPathOf(node: INode): string[] {
        const path: string[] = [];
        let current: INode | undefined = node;
        while (current) {
            path.unshift(current.name);
            current = current.parent;
        }
        return path;
    }

    private pointOf(point: XYZLike): MeasureSelectionPoint {
        return {
            x: point.x,
            y: point.y,
            z: point.z,
        };
    }

    private addSumItem(item: MeasureSelectionItem) {
        this.#sum += item.value;
        if (!this.#sumUI) {
            this.initSumUI();
        }

        const li = document.createElement("li");
        li.textContent = item.displayValue;
        this.setMeasureDataset(li, item);
        const sumUI = this.#sumUI;
        if (!sumUI) return;

        sumUI.list.append(li);
        sumUI.value.textContent = this.#sum.toFixed(2);
    }

    private setMeasureDataset(li: HTMLLIElement, item: MeasureSelectionItem) {
        li.setAttribute("data-measure-id", String(item.id));
        li.setAttribute("data-measure-type", item.type);
        li.setAttribute("data-value", String(item.value));
        li.setAttribute("data-display-value", item.displayValue);
        li.setAttribute("data-owner-id", item.ownerId);
        li.setAttribute("data-owner-name", item.ownerName);
        li.setAttribute("data-owner-path", JSON.stringify(item.ownerPath));
        li.setAttribute("data-indexes", JSON.stringify(item.indexes));
    }

    private clearMeasureItems() {
        this.#measureItems.length = 0;
    }

    protected override afterExecute(): void {
        super.afterExecute();
        this.category?.clearPropertyChanged();
        this.#disposeSet.forEach((d) => {
            d.dispose();
        });
        this.#disposeSet.clear();
        this.#sumUI?.container.remove();
        this.clearMeasureItems();
    }

    protected override async executeAsync(): Promise<void> {
        while (true) {
            this.controller = new AsyncController();
            let type: [ShapeType, I18nKeys] = [ShapeTypes.edge, "prompt.select.edges"];
            if (this.category.selectedIndex === 1) {
                type = [ShapeTypes.face, "prompt.select.faces"];
            } else if (this.category.selectedIndex === 2) {
                type = [ShapeTypes.solid, "prompt.select.solids"];
            }

            const step = new SelectShapeStep(type[0], type[1]);
            const result = await step.execute(this.document, this.controller);
            if (this.controller.result?.status !== "success") {
                if (this.#isChangedType) {
                    this.#isChangedType = false;
                    continue;
                } else {
                    return;
                }
            }
            this.createMeasure(result?.shapes[0]);
        }
    }

    private readonly createMeasure = (shape: VisualShapeData | undefined) => {
        if (!shape) return;
        if (shape.shape.shapeType === ShapeTypes.edge) {
            this.edgeMeasure(shape);
        } else if (shape.shape.shapeType === ShapeTypes.face) {
            this.faceMeasure(shape);
        } else if (shape.shape.shapeType === ShapeTypes.solid) {
            this.solidMeasure(shape);
        }
    };

    private edgeMeasure(data: VisualShapeData) {
        let edge = data.shape as IEdge;
        edge = edge.transformedMul(data.transform) as IEdge;
        const start = edge.curve.startPoint();
        const end = edge.curve.endPoint();
        const midpoint = start.add(end).multiply(0.5);
        const length = edge.length();
        const item = this.createMeasureItem(data, "edge", length, { start, end, midpoint });
        this.addSumItem(item);
        const mesh = edge.mesh.edges;
        edge.dispose();
        if (!mesh) throw new Error("Edge mesh is not available");
        mesh.lineWidth = 3;
        mesh.color = VisualConfig.highlightEdgeColor;

        const id = this.document.visual.context.displayMesh([mesh]);
        const text = this.application.activeView?.htmlText(item.displayValue, midpoint, {
            hideDelete: true,
            onDispose: () => {
                this.document.visual.context.removeMesh(id);
            },
        });
        if (text) {
            this.#disposeSet.add(text);
        }
    }

    private faceMeasure(data: VisualShapeData) {
        const face = data.shape as IFace;
        const wire = face.outerWire();
        const mesh = wire.mesh.edges;
        wire.dispose();
        if (!mesh) throw new Error("Face mesh is not available");
        mesh.lineWidth = 3;
        mesh.color = VisualConfig.highlightEdgeColor;
        mesh.position = new Float32Array(data.transform.ofPoints(mesh.position));

        const area = face.area();
        const item = this.createMeasureItem(data, "face", area);
        this.addSumItem(item);
        const center = this.wireCenter(mesh.position);
        const id = this.document.visual.context.displayMesh([mesh]);
        const text = this.application.activeView?.htmlText(item.displayValue, center, {
            hideDelete: true,
            onDispose: () => {
                this.document.visual.context.removeMesh(id);
            },
        });
        if (text) {
            this.#disposeSet.add(text);
        }
    }

    private wireCenter(points: ArrayLike<number>) {
        const center = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < points.length; i += 3) {
            center.x += points[i];
            center.y += points[i + 1];
            center.z += points[i + 2];
        }

        const length = points.length / 3;
        center.x /= length;
        center.y /= length;
        center.z /= length;
        return center;
    }

    private solidMeasure(data: VisualShapeData) {
        const solid = data.shape as ISolid;
        const center = BoundingBox.center(data.owner.boundingBox());
        const mesh = solid.mesh.edges;
        if (!mesh) throw new Error("Solid mesh is not available");
        mesh.lineWidth = 3;
        mesh.color = VisualConfig.highlightEdgeColor;
        mesh.position = new Float32Array(data.transform.ofPoints(mesh.position));

        const volume = solid.volume();
        const item = this.createMeasureItem(data, "solid", volume);
        this.addSumItem(item);
        const id = this.document.visual.context.displayMesh([mesh]);
        const text = this.application.activeView?.htmlText(
            item.displayValue,
            data.transform.ofPoint(center),
            {
                hideDelete: true,
                onDispose: () => {
                    this.document.visual.context.removeMesh(id);
                },
            },
        );
        if (text) {
            this.#disposeSet.add(text);
        }
    }
}
