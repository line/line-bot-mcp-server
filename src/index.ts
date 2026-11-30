#!/usr/bin/env node

/**
 * Copyright 2025 LY Corporation
 *
 * LINE Corporation licenses this file to you under the Apache License,
 * version 2.0 (the "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at:
 *
 *   https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
 * WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
 * License for the specific language governing permissions and limitations
 * under the License.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { McpServer } from "@modelcontextprotocol/server";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import path from "path";
import { fileURLToPath } from "url";
import * as line from "@line/bot-sdk";
import { LINE_BOT_MCP_SERVER_VERSION, USER_AGENT } from "./version.js";
import CancelRichMenuDefault from "./tools/cancelRichMenuDefault.js";
import PushTextMessage from "./tools/pushTextMessage.js";
import PushFlexMessage from "./tools/pushFlexMessage.js";
import BroadcastTextMessage from "./tools/broadcastTextMessage.js";
import BroadcastFlexMessage from "./tools/broadcastFlexMessage.js";
import GetProfile from "./tools/getProfile.js";
import GetMessageQuota from "./tools/getMessageQuota.js";
import GetRichMenuList from "./tools/getRichMenuList.js";
import DeleteRichMenu from "./tools/deleteRichMenu.js";
import SetRichMenuDefault from "./tools/setRichMenuDefault.js";
import CreateRichMenu from "./tools/createRichMenu.js";
import CreateRichMenuFromImage from "./tools/createRichMenuFromImage.js";
import GetRichMenuAssignment from "./tools/getRichMenuAssignment.js";
import SetRichMenuAlias from "./tools/setRichMenuAlias.js";
import GetRichMenuAliasList from "./tools/getRichMenuAliasList.js";
import DeleteRichMenuAlias from "./tools/deleteRichMenuAlias.js";
import GetFollowerIds from "./tools/getFollowerIds.js";
import GetGroupSummary from "./tools/getGroupSummary.js";

if (!process.env.CHANNEL_ACCESS_TOKEN) {
  console.error("Please set CHANNEL_ACCESS_TOKEN");
  process.exit(1);
}

const channelAccessToken = process.env.CHANNEL_ACCESS_TOKEN;
const destinationId = process.env.DESTINATION_USER_ID || "";
const messagingApiBaseUrl = process.env.LINE_MESSAGING_API_BASE_URL;

const lineBotClient = line.LineBotClient.fromChannelAccessToken({
  channelAccessToken: channelAccessToken,
  apiBaseURL: messagingApiBaseUrl,
  defaultHeaders: {
    "User-Agent": USER_AGENT,
  },
});

// Agent Skills served over MCP (e.g. how to design and publish a rich menu).
const skillsRoot =
  process.env.SKILLS_PATH ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "skills");
const skills = await loadSkills(skillsRoot);

serveStdio(
  () => {
    const server = new McpServer({
      name: "line-bot",
      version: LINE_BOT_MCP_SERVER_VERSION,
    });

    new PushTextMessage(lineBotClient, destinationId).register(server);
    new PushFlexMessage(lineBotClient, destinationId).register(server);
    new BroadcastTextMessage(lineBotClient).register(server);
    new BroadcastFlexMessage(lineBotClient).register(server);
    new GetProfile(lineBotClient, destinationId).register(server);
    new GetMessageQuota(lineBotClient).register(server);
    new GetRichMenuList(lineBotClient).register(server);
    new DeleteRichMenu(lineBotClient).register(server);
    new SetRichMenuDefault(lineBotClient).register(server);
    new CancelRichMenuDefault(lineBotClient).register(server);
    new CreateRichMenu(lineBotClient).register(server);
    new CreateRichMenuFromImage(lineBotClient).register(server);
    new GetRichMenuAssignment(lineBotClient, destinationId).register(server);
    new SetRichMenuAlias(lineBotClient).register(server);
    new GetRichMenuAliasList(lineBotClient).register(server);
    new DeleteRichMenuAlias(lineBotClient).register(server);
    new GetFollowerIds(lineBotClient).register(server);
    new GetGroupSummary(lineBotClient).register(server);
    skills.attach(server);

    return server;
  },
  {
    onerror(error) {
      console.error("MCP stdio server error:", error);
    },
  },
);
