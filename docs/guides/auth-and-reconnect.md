# Rails ActionCable in React Native with an auth token and reconnects

Updated 28.12.2026. Checked with version 3.1.0 of this library, Rails 8.1.4.1 and the sources of React Native.

To use Rails ActionCable in React Native, open the cable with an `Authorization` header, check the token in `ApplicationCable::Connection`, and fetch missed messages over HTTP every time a subscription reports `connected`. Reconnects after a lost network come from the client. An expired token does not: Rails closes the connection for good, and the app has to get a new token and connect again.

## What goes wrong with the usual client

`@rails/actioncable` is written for a browser. It listens to `document` to notice that the page is visible again, and a browser has no way to send your own headers with a WebSocket. A mobile app has no page and no session cookie by default, but [WebSocket in React Native](https://reactnative.dev/docs/network#websocket-support) takes headers. This library is the Rails client with those parts changed: `AppState` instead of `document`, and headers that you can compute anew for each connection.

| Situation | Who deals with it |
|---|---|
| The network is lost or the server restarts | The client: it connects again and repeats the subscriptions |
| The app comes back from the background | The client: it checks the connection and opens it again when it is dead |
| Messages sent while the phone was away | Your app: ActionCable does not store them |
| The token has expired | Your app: get a new token, then call `connect()` |
| The user may not read this room | Your app: the subscription gets `rejected` |

## 1. Check the token in Rails

Rails has signed tokens with a purpose and a lifetime since version 7.1:

```ruby
# app/models/user.rb
class User < ApplicationRecord
  generates_token_for :cable, expires_in: 1.hour
end

# app/channels/application_cable/connection.rb
module ApplicationCable
  class Connection < ActionCable::Connection::Base
    identified_by :current_user

    def connect
      token = request.headers["Authorization"].to_s.delete_prefix("Bearer ")
      self.current_user = User.find_by_token_for(:cable, token) || reject_unauthorized_connection
    end
  end
end
```

Send `user.generate_token_for(:cable)` to the app with your usual sign-in or refresh request. JWT or any other token works in the same place.

Check the room as well. A valid user is not a member of every room:

```ruby
# app/channels/chat_channel.rb
class ChatChannel < ApplicationCable::Channel
  def subscribed
    room = current_user.rooms.find_by(id: params[:roomId])
    return reject unless room

    stream_for room
  end

  def send_message(data)
    room = current_user.rooms.find(params[:roomId])
    message = room.messages.create!(user: current_user, text: data["text"])
    ChatChannel.broadcast_to(room, message.as_json)
  end
end
```

## 2. Open the cable with the token

```bash
npm install @kesha-antonov/react-native-action-cable
```

Pass a function and not an object, so that every reconnect takes the current token:

```ts
// cable.ts
import { ActionCable } from '@kesha-antonov/react-native-action-cable'

const CABLE_URL = 'wss://example.com/cable'

let token = ''

export function setCableToken(value: string) {
  token = value
}

export const consumer = ActionCable.createConsumer(CABLE_URL, () => ({
  Authorization: `Bearer ${token}`,
}))
```

The function is called synchronously, so it cannot wait for secure storage. Read the token from storage when the app starts, keep it in memory, and only then subscribe. The connection opens with the first subscription.

Keep one consumer for the whole app, as this module does. `getOrCreateConsumer` finds an existing one by the address and the headers together, so with a new token it makes a second connection.

## 3. Subscribe, and catch up after each connect

```ts
// chat.ts
import type { ConnectedPayload, Consumer } from '@kesha-antonov/react-native-action-cable'

export interface Message {
  id: number
  text: string
}

interface Handlers {
  onMessage: (message: Message) => void
  /** Load what is newer than the last message on the screen, over HTTP */
  onCatchUp: () => void
  onForbidden: () => void
}

export function openRoom(consumer: Consumer, roomId: number, handlers: Handlers) {
  const channel = consumer.subscriptions.create({ channel: 'ChatChannel', roomId })

  channel.on('connected', (_payload: ConnectedPayload) => handlers.onCatchUp())
  channel.on('received', (message: Message) => handlers.onMessage(message))
  channel.on('rejected', handlers.onForbidden)

  return {
    send: (text: string) => channel.perform('send_message', { text }),
    close: () => {
      channel.removeAllListeners()
      channel.unsubscribe()
    },
  }
}
```

Catch up on every `connected`, not only when `reconnected` is true. That flag is false for the first connection and also after you have called `connect()` yourself. The same message can then arrive twice, so keep messages by `id`.

`perform` sends nothing while the socket is closed and does not tell you. Send what must not be lost with a normal HTTP request, and use the cable to deliver it to others.

In a component the subscription lives in an effect:

```ts
import { useEffect } from 'react'
import { consumer } from './cable'
import { openRoom } from './chat'

export function useRoom(roomId: number, onNews: () => void) {
  useEffect(() => {
    const room = openRoom(consumer, roomId, {
      onMessage: onNews,
      onCatchUp: onNews,
      onForbidden: () => console.warn('No access to this room'),
    })
    return room.close
  }, [roomId, onNews])
}
```

## 4. Refresh an expired token

When `reject_unauthorized_connection` runs, Rails sends a `disconnect` message with `reconnect: false`. The client obeys and stops trying. That is right, the same token would be refused again, but somebody has to continue:

```ts
import type { Consumer, DisconnectedPayload, Subscription } from '@kesha-antonov/react-native-action-cable'

/** `refresh` gets a new token and stores it, and resolves false when the user has to sign in */
export function reconnectWithNewToken(consumer: Consumer, channel: Subscription, refresh: () => Promise<boolean>) {
  let refreshing = false

  channel.on('disconnected', async ({ willAttemptReconnect }: DisconnectedPayload) => {
    if (willAttemptReconnect || refreshing) return

    refreshing = true
    try {
      if (await refresh()) consumer.connect()
    }
    catch {
      // No network: call consumer.connect() again when it is back
    }
    finally {
      refreshing = false
    }
  })
}
```

- `willAttemptReconnect: false` means that the client has given up. You get the same after your own `consumer.disconnect()`, so remove the listener before you sign the user out
- After `connect()` the subscriptions are sent again by themselves, there is no need to create them anew
- Rails checks the token only when the connection opens. To end the session of a blocked user, call `ActionCable.server.remote_connections.where(current_user: user).disconnect(reconnect: false)`

On sign out call `consumer.disconnect()`.

## How fast it reconnects

The server sends a ping every 3 seconds. The client looks every 6 to 12 seconds, and when nothing has come for 6 seconds, it takes the connection for dead and opens a new one. The pauses between the tries grow. When the app becomes active, it checks after 200 ms and does not wait for the next try.

In the background the system stops the app, and the socket goes with it. For news that must reach a closed app use push notifications.

## If it does not connect

- The Rails log says `Request origin not allowed`: Rails compares the `Origin` header with its own address. React Native fills in the address of the cable, so this normally passes. Behind a proxy that ends TLS, Rails may take the request for plain http: pass `X-Forwarded-Proto`, or add the address to `config.action_cable.allowed_request_origins`
- It works on the simulator and not on a phone: `localhost` is the phone itself there. Use the address of your computer in the network
- `error` comes again and again, but never `disconnected`: the connection has not opened even once. Check the address, the path `/cable` and the certificate

## Questions

### Can I send the token in the URL?

Yes, `createConsumer` takes a function for the address too. But addresses end up in the logs of servers and proxies, so prefer the header. In a browser there are no headers for a WebSocket, and a short-lived token in the address or a cookie is the usual way.

### Does it work with Expo?

Yes. The library has no native code, so it needs no config plugin and no build of its own.

### Do I need this library?

No. `@rails/actioncable` can be made to work with a replacement for `document` and a WebSocket class of your own that adds the headers. This library saves you from keeping those up to date. For a server that is not Rails take a plain `WebSocket`, because ActionCable is a protocol of Rails.
