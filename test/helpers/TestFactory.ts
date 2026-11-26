import builtinShapesPlugin, { Group } from "../../plugins/builtin-shapes/src/index";
import { AppHost, type AssembledApp } from "../../src/host/AppHost";
import type { DocumentStore } from "../../src/kernel/application/DocumentStore";
import { Document } from "../../src/kernel/domain/Document";
import { ShapeRegistry } from "../../src/kernel/extension/ShapeRegistry";
import { SvgCodec } from "../../src/kernel/infrastructure/SvgCodec";
import { SvgFileStore } from "../../src/kernel/infrastructure/SvgFileStore";
import { MemoryStore } from "./MemoryStore";

export function createBuiltinShapeRegistry(): ShapeRegistry {
  const registry = new ShapeRegistry();
  builtinShapesPlugin.activate({
    registerShape: provider => registry.register(provider),
    registerCommand: () => undefined,
    registerTreeDecorator: () => undefined,
    registerAttributeHandler: () => undefined,
    onSessionEvent: () => () => undefined,
  });
  return registry;
}

export function createTestDocument(width = 800, height = 600): Document {
  return new Document(width, height, id => new Group(id));
}

export function createTestCodec(): SvgCodec {
  return new SvgCodec(createBuiltinShapeRegistry());
}

export function createTestFileStore(): SvgFileStore {
  return new SvgFileStore(createTestCodec());
}

export function createBaselineApp(store: DocumentStore = new MemoryStore()): AssembledApp {
  return new AppHost().create({ store, disableOptionalPlugins: true });
}
