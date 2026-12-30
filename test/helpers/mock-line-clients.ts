import { vi } from "vitest";
import type { LineBotClient } from "@line/bot-sdk";

export function createMockLineBotClient() {
  return {
    pushMessage: vi.fn(),
    broadcast: vi.fn(),
    getProfile: vi.fn(),
    getGroupSummary: vi.fn(),
    getNumberOfFollowers: vi.fn(),
    getMessageQuota: vi.fn(),
    getMessageQuotaConsumption: vi.fn(),
    getRichMenuList: vi.fn(),
    deleteRichMenu: vi.fn(),
    setDefaultRichMenu: vi.fn(),
    cancelDefaultRichMenu: vi.fn(),
    createRichMenu: vi.fn(),
    getFollowers: vi.fn(),
    setRichMenuImage: vi.fn(),
    getRichMenuAlias: vi.fn(),
    createRichMenuAlias: vi.fn(),
    updateRichMenuAlias: vi.fn(),
  } as unknown as LineBotClient;
}
