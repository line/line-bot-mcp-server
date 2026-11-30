[日本語版 READMEはこちら](README.ja.md)

# LINE Bot MCP Server

[![npmjs](https://badge.fury.io/js/%40line%2Fline-bot-mcp-server.svg)](https://www.npmjs.com/package/@line/line-bot-mcp-server)

[Model Context Protocol (MCP)](https://github.com/modelcontextprotocol) server implementation that integrates the LINE Messaging API to connect an AI Agent to the LINE Official Account.

![](/assets/demo.png)

> [!NOTE]
> This repository is provided as a preview version. While we offer it for experimental purposes, please be aware that it may not include complete functionality or comprehensive support.

## Tools

1. **push_text_message**
   - Push a simple text message to a user via LINE.
   - **Inputs:**
     - `userId` (string?): The user ID to receive a message. Defaults to DESTINATION_USER_ID. Either `userId` or `DESTINATION_USER_ID` must be set.
     - `message.text` (string): The plain text content to send to the user.
2. **push_flex_message**
   - Push a highly customizable flex message to a user via LINE.
   - **Inputs:**
     - `userId` (string?): The user ID to receive a message. Defaults to DESTINATION_USER_ID. Either `userId` or `DESTINATION_USER_ID` must be set.
     - `message.altText` (string): Alternative text shown when flex message cannot be displayed.
     - `message.contents` (any): The contents of the flex message. This is a JSON object that defines the layout and components of the message.
     - `message.contents.type` (enum): Type of the container. 'bubble' for single container, 'carousel' for multiple swipeable bubbles.
3. **broadcast_text_message**
   - Broadcast a simple text message via LINE to all users who have followed your LINE Official Account.
   - **Inputs:**
     - `message.text` (string): The plain text content to send to the users.
4. **broadcast_flex_message**
   - Broadcast a highly customizable flex message via LINE to all users who have added your LINE Official Account.
   - **Inputs:**
     - `message.altText` (string): Alternative text shown when flex message cannot be displayed.
     - `message.contents` (any): The contents of the flex message. This is a JSON object that defines the layout and components of the message.
     - `message.contents.type` (enum): Type of the container. 'bubble' for single container, 'carousel' for multiple swipeable bubbles.
5. **get_profile**
   - Get detailed profile information of a LINE user including display name, profile picture URL, status message and language.
   - **Inputs:**
     - `userId` (string?): The ID of the user whose profile you want to retrieve. Defaults to DESTINATION_USER_ID.
6. **get_message_quota**
   - Get the message quota and consumption of the LINE Official Account. This shows the monthly message limit and current usage.
   - **Inputs:**
     - None
7. **get_rich_menu_list**
   - Get the list of rich menus associated with your LINE Official Account.
   - **Inputs:**
     - None
8. **delete_rich_menu**
   - Delete a rich menu from your LINE Official Account.
   - **Inputs:**
     - `richMenuId` (string): The ID of the rich menu to delete.
9. **set_rich_menu_default**
    - Set a rich menu as the default rich menu.
    - **Inputs:**
      - `richMenuId` (string): The ID of the rich menu to set as default.
10. **cancel_rich_menu_default**
    - Cancel the default rich menu.
    - **Inputs:**
      - None
11. **create_rich_menu**
    - Create a rich menu based on the given actions. Generate and upload an image. Set as default.
    - **Inputs:**
      - `chatBarText` (string): Text displayed in chat bar, also used as rich menu name.
      - `actions` (array): The actions of the rich menu. You can specify minimum 1 to maximum 6 actions. Each action can be one of the following types:
        - `postback`: For sending a postback action
        - `message`: For sending a text message
        - `uri`: For opening a URL
        - `datetimepicker`: For opening a date/time picker
        - `camera`: For opening the camera
        - `cameraRoll`: For opening the camera roll
        - `location`: For sending the current location
        - `richmenuswitch`: For switching to another rich menu
        - `clipboard`: For copying text to clipboard

12. **create_rich_menu_from_image**
    - Create a rich menu from an image you prepared and its tappable areas. The rich menu is only created; it is not set as default. Use `set_rich_menu_default` to show it to users.
    - The image is checked before anything is sent to LINE: PNG or JPEG, the same pixel size as `size`, width 800-2500px, height 250px or more, aspect ratio (width/height) 1.45 or more, up to 1MB.
    - See the `line-rich-menu` skill for the available layouts and how to make the image.
    - **Inputs:**
      - `imagePath` (string): Absolute path to a local PNG or JPEG file. When running with Docker, mount the directory that contains the image.
      - `chatBarText` (string): Text displayed in chat bar, also used as rich menu name.
      - `size` (object): `width` and `height` of the rich menu in pixels, e.g. 2500x1686 or 2500x843. The image must have exactly this size.
      - `areas` (array): The tappable areas of the rich menu. You can specify minimum 1 to maximum 20 areas. Each area must fit inside `size`.
        - `bounds` (object): `x`, `y`, `width` and `height` of the area in pixels.
        - `action` (object): The action performed when the area is tapped. The same action types as `create_rich_menu` are available.
13. **get_rich_menu_assignment**
    - Show which rich menu is assigned to whom: the default rich menu for all users, the rich menu linked to a specific user, and which of them that user actually sees. Useful to confirm the result of `set_rich_menu_default` without opening the LINE app.
    - **Inputs:**
      - `userId` (string?): The ID of the user to check the linked rich menu for. Defaults to DESTINATION_USER_ID. When neither is set, only the default rich menu is returned.
14. **set_rich_menu_alias**
    - Point a rich menu alias at a rich menu. The alias is created if it does not exist, and moved if it points at another rich menu. Aliases are what a `richmenuswitch` action refers to, so this is how tab-style rich menus are wired together.
    - **Inputs:**
      - `richMenuAliasId` (string): The alias ID, unique in the LINE Official Account. Up to 32 characters.
      - `richMenuId` (string): The ID of the rich menu the alias should point at.
15. **get_rich_menu_alias_list**
    - Get the list of rich menu aliases and the rich menu each alias points at.
    - **Inputs:**
      - None
16. **delete_rich_menu_alias**
    - Delete a rich menu alias. The rich menu it points at is not deleted.
    - **Inputs:**
      - `richMenuAliasId` (string): The ID of the rich menu alias to delete.
17. **get_follower_ids**
    - Get a list of user IDs of users who have added the LINE Official Account as a friend. This allows you to obtain user IDs for sending messages without manually preparing them.
    - **Inputs:**
      - `start` (string?): Continuation token to get the next array of user IDs. Returned in the `next` property of a previous response.
      - `limit` (number?): The maximum number of user IDs to retrieve in a single request.
18. **get_group_summary**
    - Get the group chat summary including group ID, group name, and group icon URL, using the group ID.
    - **Inputs:**
      - `groupId` (string): The group ID of the target group chat.

## Skills

This server also serves [Agent Skills](https://agentskills.io/) over MCP (the [Skills extension](https://skills.extensions.modelcontextprotocol.io/)). Clients that support the extension can discover and read them.

- **line-rich-menu**: How to design and publish a rich menu. Covers the available sizes and layouts, how to draw the image and convert it to PNG, and how to create the menu, set it as default and confirm who sees it.

The skills are in the [`skills`](./skills) directory, so you can also install them into your agent directly.

## Installation (Using npx)

requirements:
- Node.js v22 or later

### Step 1: Create LINE Official Account

This MCP server utilizes a LINE Official Account. If you do not have one, please create it by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-started/#create-oa). 

If you have a LINE Official Account, enable the Messaging API for your LINE Official Account by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-started/#using-oa-manager).

### Step 2: Configure AI Agent

Please add the following configuration for an AI Agent like Claude Desktop or Cline. 

Set the environment variables or arguments as follows:

- `CHANNEL_ACCESS_TOKEN`: (required) Channel Access Token. You can confirm this by following [this instructions](https://developers.line.biz/en/docs/basics/channel-access-token/#long-lived-channel-access-token).
- `DESTINATION_USER_ID`: (optional) The default user ID of the recipient. If the Tool's input does not include `userId`, `DESTINATION_USER_ID` is required. You can confirm this by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/#get-own-user-id).

```json
{
  "mcpServers": {
    "line-bot": {
      "command": "npx",
      "args": [
        "@line/line-bot-mcp-server"
      ],
      "env": {
        "NPM_CONFIG_IGNORE_SCRIPTS": "true",
        "CHANNEL_ACCESS_TOKEN" : "FILL_HERE",
        "DESTINATION_USER_ID" : "FILL_HERE"
      }
    }
  }
}
```

## Installation (Using Docker)

### Step 1: Create LINE Official Account

This MCP server utilizes a LINE Official Account. If you do not have one, please create it by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-started/#create-oa).

If you have a LINE Official Account, enable the Messaging API for your LINE Official Account by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-started/#using-oa-manager).


### Step 2: Build line-bot-mcp-server image

Clone this repository:

```
git clone git@github.com:line/line-bot-mcp-server.git
```

Build the Docker image:

```
docker build -t line/line-bot-mcp-server .
```

### Step 3: Configure AI Agent

Please add the following configuration for an AI Agent like Claude Desktop or Cline.

Set the environment variables or arguments as follows:

- `mcpServers.args`: (required) The path to `line-bot-mcp-server`.
- `CHANNEL_ACCESS_TOKEN`: (required) Channel Access Token. You can confirm this by following [this instructions](https://developers.line.biz/en/docs/basics/channel-access-token/#long-lived-channel-access-token).
- `DESTINATION_USER_ID`: (optional) The default user ID of the recipient. If the Tool's input does not include `userId`, `DESTINATION_USER_ID` is required.
You can confirm this by following [this instructions](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/#get-own-user-id).


```json
{
  "mcpServers": {
    "line-bot": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "CHANNEL_ACCESS_TOKEN",
        "-e",
        "DESTINATION_USER_ID",
        "line/line-bot-mcp-server"
      ],
      "env": {
        "CHANNEL_ACCESS_TOKEN" : "FILL_HERE",
        "DESTINATION_USER_ID" : "FILL_HERE"
      }
    }
  }
}
```

## Local Development with Inspector

You can use the MCP Inspector to test and debug the server locally.

### Prerequisites

1. Clone the repository:
```bash
git clone git@github.com:line/line-bot-mcp-server.git
cd line-bot-mcp-server
```

2. Install dependencies:
```bash
npm install
```

3. Build the project:
```bash
npm run build
```

### Run the Inspector

After building the project, you can start the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector node dist/index.js \
  -e CHANNEL_ACCESS_TOKEN="YOUR_CHANNEL_ACCESS_TOKEN" \
  -e DESTINATION_USER_ID="YOUR_DESTINATION_USER_ID"
```

This will start the MCP Inspector interface where you can interact with the LINE Bot MCP Server tools and test their functionality.

## Versioning

This project respects semantic versioning

See http://semver.org/

## Contributing

Please check [CONTRIBUTING](./CONTRIBUTING.md) before making a contribution.
