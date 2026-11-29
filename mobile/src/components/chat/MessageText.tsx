import { Typography } from "heroui-native";
import { memo, type JSX, type ReactNode } from "react";
import { Linking, Text, View } from "react-native";
import type { MessageMention } from "@shared/types/message";
import { splitMentions } from "@/lib/mentions";

/**
 * Cuerpo de un mensaje de texto. Entiende el mismo formato que la web escribe y
 * muestra (frontend/src/lib/liveFormat.ts y MessageBody.tsx): **negrita**,
 * *cursiva*, ~~tachado~~, `código`, bloques ```código```, [links](url), URLs
 * sueltas y @menciones resueltas por el backend.
 */
const TOKEN_RE =
  /```(?<fenceLang>[a-zA-Z0-9_+-]*)\n?(?<fenceBody>[\s\S]*?)```|`(?<code>[^`\n]+)`|\*\*(?<bold>[^\n]+?)\*\*|~~(?<strike>[^\n]+?)~~|\*(?<italic>[^\n*]+?)\*|\[(?<linkText>[^\]\n]+)\]\((?<linkUrl>https?:\/\/[^\s)]+)\)/g;
const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/g;

interface Props {
  body: string;
  own: boolean;
  mentions: MessageMention[];
  currentUserId?: string | null;
  /** Texto más chico para citas y vistas previas. */
  compact?: boolean;
}

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => {});
}

function MessageText({ body, own, mentions, currentUserId, compact }: Props): JSX.Element {
  const textColor = own ? "text-bubble-own-foreground" : "text-foreground";
  const linkClass = own ? "underline text-bubble-own-foreground" : "underline text-link";
  const codeClass = own ? "bg-black/25 text-white" : "bg-surface-tertiary text-foreground";
  const blocks: JSX.Element[] = [];
  let inline: ReactNode[] = [];
  let key = 0;

  const flushInline = () => {
    if (!inline.length) return;
    blocks.push(
      <Text
        key={key++}
        className={`font-normal ${compact ? "text-[14px] leading-[19px]" : "text-[15.5px] leading-[22px]"} ${textColor}`}
        selectable={false}
      >
        {inline}
      </Text>,
    );
    inline = [];
  };

  /** Texto plano: menciones y URLs sueltas. */
  const pushPlain = (text: string) => {
    for (const segment of splitMentions(text, mentions)) {
      if (segment.mention) {
        const self = segment.mention.user_id === currentUserId;
        inline.push(
          <Text
            key={key++}
            className={`font-semibold ${
              self ? (own ? "bg-black/30 text-white" : "bg-accent text-accent-foreground") : own ? "underline" : "text-accent"
            }`}
          >
            {segment.text}
          </Text>,
        );
        continue;
      }
      let last = 0;
      for (const match of segment.text.matchAll(URL_RE)) {
        const index = match.index ?? 0;
        if (index > last) inline.push(segment.text.slice(last, index));
        const url = match[0];
        inline.push(
          <Text key={key++} className={linkClass} onPress={() => openUrl(url)}>
            {url}
          </Text>,
        );
        last = index + url.length;
      }
      if (last < segment.text.length) inline.push(segment.text.slice(last));
    }
  };

  let lastIndex = 0;
  // matchAll trabaja sobre una copia de la regex: no hace falta resetear lastIndex.
  for (const match of body.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) pushPlain(body.slice(lastIndex, index));
    const g = match.groups ?? {};
    if (g.fenceBody !== undefined) {
      flushInline();
      blocks.push(
        <View key={key++} className={`my-1 rounded-xl px-3 py-2 ${codeClass}`}>
          <Text className={`font-mono text-[13px] leading-[18px] ${own ? "text-white" : "text-foreground"}`}>
            {g.fenceBody.replace(/\n$/, "")}
          </Text>
        </View>,
      );
    } else if (g.code !== undefined) {
      inline.push(
        <Text key={key++} className={`font-mono text-[13.5px] ${codeClass}`}>
          {` ${g.code} `}
        </Text>,
      );
    } else if (g.bold !== undefined) {
      inline.push(<Text key={key++} className="font-bold">{g.bold}</Text>);
    } else if (g.strike !== undefined) {
      inline.push(<Text key={key++} className="line-through opacity-80">{g.strike}</Text>);
    } else if (g.italic !== undefined) {
      inline.push(<Text key={key++} className="italic">{g.italic}</Text>);
    } else if (g.linkText !== undefined && g.linkUrl) {
      const url = g.linkUrl;
      inline.push(
        <Text key={key++} className={linkClass} onPress={() => openUrl(url)}>
          {g.linkText}
        </Text>,
      );
    }
    lastIndex = index + match[0].length;
  }
  if (lastIndex < body.length) pushPlain(body.slice(lastIndex));
  flushInline();

  if (blocks.length === 1) return blocks[0];
  return <View>{blocks.length ? blocks : <Typography> </Typography>}</View>;
}

export default memo(MessageText);
