"""
Tools — Connect the Telegram bot
What it does: Checks the bot, lists the groups it can see, and tells Telegram where to deliver messages.
Branch: pillar/chat
Connects to: community/chat_bridge.py
Run: python3 tools/connect_telegram.py <file holding the bot key> [--deliver-to https://our-site]
"""
import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "community"))
import chat_bridge


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("key_file", type=pathlib.Path)
    parser.add_argument("--deliver-to", help="Site address. Turns on message delivery.")
    choices = parser.parse_args()
    token = choices.key_file.read_text(encoding="utf-8").strip()

    bot = chat_bridge.telegram_request(token, "getMe", {})
    print(f"Bot: @{bot['username']}")
    print(f"Reads every group message: {bot.get('can_read_all_group_messages')}")
    if choices.deliver_to:
        chat_bridge.telegram_request(token, "setWebhook", {
            "url": choices.deliver_to.rstrip("/") + chat_bridge.WEBHOOK_PATH,
            "secret_token": chat_bridge.telegram_secret(token),
            "allowed_updates": ["message", "edited_message"],
        })
        print("Telegram will now deliver new messages to the site.")
    delivery = chat_bridge.telegram_request(token, "getWebhookInfo", {})
    print(f"Delivers to: {delivery['url'] or 'nowhere yet'}. Last error: {delivery.get('last_error_message', 'none')}")
    if delivery["url"]:
        return
    # Telegram only lists recent activity while delivery is off.
    for update in chat_bridge.telegram_request(token, "getUpdates", {}):
        for event in update.values():
            if isinstance(event, dict) and event.get("chat", {}).get("type") in ("group", "supergroup"):
                print(f"Group: {event['chat']['title']} = {event['chat']['id']}")


if __name__ == "__main__":
    main()
