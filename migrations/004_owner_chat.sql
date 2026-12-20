create table if not exists bot_chat_messages (
  id bigserial primary key,
  telegram_id text not null,
  direction text not null,
  message_text text not null,
  created_at timestamptz not null default now()
);

create index if not exists bot_chat_messages_user_idx
  on bot_chat_messages (telegram_id, created_at);
