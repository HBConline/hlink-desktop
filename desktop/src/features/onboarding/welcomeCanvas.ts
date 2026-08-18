import { getCanvas, setCanvas } from "@/shared/api/tauri";

export const WELCOME_CANVAS_CONTENT = `# 欢迎使用 Hlink

这个私密频道是你熟悉环境的基地。在这里你可以创建和管理 AI 代理，帮助你学习应用、排查设置问题，并共同推进你正在构建的内容。

## 与你的代理协作

- 创建代理后，在消息中提及它们即可开始对话。
- 当你希望获得不同视角时，可以把多个代理拉进同一个对话。
- 把决策、进展和结果保留在频道中，让每个人都共享相同的上下文。

## 尝试一些东西

把你正在构建的内容带给团队，或给他们一个快速挑战。

## 获取帮助

在此提问，或阅读 [Hlink 用户指南](https://github.com/block/buzz#readme)。
`;

type WelcomeCanvasClient = {
  getCanvas: typeof getCanvas;
  setCanvas: typeof setCanvas;
};

/** Seed the Welcome canvas without overwriting anything the user has written. */
export async function ensureWelcomeCanvas(
  channelId: string,
  client: WelcomeCanvasClient = { getCanvas, setCanvas },
) {
  const existing = await client.getCanvas(channelId);
  // Nullish (not `!== null`) so an absent field can never masquerade as an
  // existing canvas — that exact mismatch silently skipped seeding before.
  if (existing.updatedAt != null || existing.author != null) {
    return false;
  }

  await client.setCanvas({ channelId, content: WELCOME_CANVAS_CONTENT });
  return true;
}
