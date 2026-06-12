// Part of the Chili3d Project, under the AGPL-3.0 License.
// See LICENSE file in the project root for full license information.

type PromiseTry = <T, TArgs extends unknown[]>(
    callback: (...args: TArgs) => T | PromiseLike<T>,
    ...args: TArgs
) => Promise<Awaited<T>>;

type IteratorPrototypeWithHelpers = {
    find?: <T>(this: Iterable<T>, predicate: (value: T, index: number) => boolean) => T | undefined;
    map?: <T, U>(this: Iterable<T>, mapper: (value: T, index: number) => U) => IterableIterator<U>;
    filter?: <T>(this: Iterable<T>, predicate: (value: T, index: number) => boolean) => IterableIterator<T>;
    toArray?: <T>(this: Iterable<T>) => T[];
};

type ObjectConstructorWithGroupBy = ObjectConstructor & {
    groupBy?: <T, K extends PropertyKey>(
        items: Iterable<T>,
        callback: (item: T, index: number) => K,
    ) => Partial<Record<K, T[]>>;
};

declare global {
    interface PromiseConstructor {
        try: PromiseTry;
    }
}

if (!Promise.try) {
    Object.defineProperty(Promise, "try", {
        configurable: true,
        value: <T, TArgs extends unknown[]>(
            callback: (...args: TArgs) => T | PromiseLike<T>,
            ...args: TArgs
        ) =>
            new Promise<Awaited<T>>((resolve) => {
                resolve(callback(...args) as Awaited<T>);
            }),
        writable: true,
    });
}

const iteratorPrototype = Object.getPrototypeOf(
    Object.getPrototypeOf(new Map().keys()),
) as IteratorPrototypeWithHelpers;

if (!iteratorPrototype.find) {
    Object.defineProperty(iteratorPrototype, "find", {
        configurable: true,
        value: function find<T>(
            this: Iterable<T>,
            predicate: (value: T, index: number) => boolean,
        ): T | undefined {
            let index = 0;
            for (const value of this) {
                if (predicate(value, index++)) {
                    return value;
                }
            }
            return undefined;
        },
        writable: true,
    });
}

if (!iteratorPrototype.map) {
    Object.defineProperty(iteratorPrototype, "map", {
        configurable: true,
        value: function* map<T, U>(
            this: Iterable<T>,
            mapper: (value: T, index: number) => U,
        ): IterableIterator<U> {
            let index = 0;
            for (const value of this) {
                yield mapper(value, index++);
            }
        },
        writable: true,
    });
}

if (!iteratorPrototype.filter) {
    Object.defineProperty(iteratorPrototype, "filter", {
        configurable: true,
        value: function* filter<T>(
            this: Iterable<T>,
            predicate: (value: T, index: number) => boolean,
        ): IterableIterator<T> {
            let index = 0;
            for (const value of this) {
                if (predicate(value, index++)) {
                    yield value;
                }
            }
        },
        writable: true,
    });
}

if (!iteratorPrototype.toArray) {
    Object.defineProperty(iteratorPrototype, "toArray", {
        configurable: true,
        value: function toArray<T>(this: Iterable<T>): T[] {
            return [...this];
        },
        writable: true,
    });
}

const objectConstructor = Object as ObjectConstructorWithGroupBy;

if (!objectConstructor.groupBy) {
    Object.defineProperty(Object, "groupBy", {
        configurable: true,
        value: <T, K extends PropertyKey>(
            items: Iterable<T>,
            callback: (item: T, index: number) => K,
        ): Partial<Record<K, T[]>> => {
            const groups: Partial<Record<K, T[]>> = {};
            let index = 0;
            for (const item of items) {
                const key = callback(item, index++);
                const group = groups[key] ?? [];
                group.push(item);
                groups[key] = group;
            }
            return groups;
        },
        writable: true,
    });
}

export {};
