import type { SceneItem } from '../types/video';

export type CustomTemplateRenderer = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneItem,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
) => void;

const customTemplates = new Map<string, CustomTemplateRenderer>();

export function registerCustomSceneTemplate(id: string, renderer: CustomTemplateRenderer): void {
  const key = id.trim().toLowerCase();
  if (!key) return;
  customTemplates.set(key, renderer);
}

export function getCustomSceneTemplate(id: string | undefined): CustomTemplateRenderer | undefined {
  if (!id) return undefined;
  return customTemplates.get(id.trim().toLowerCase());
}

export function listCustomSceneTemplates(): string[] {
  return Array.from(customTemplates.keys());
}
