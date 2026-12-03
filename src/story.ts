export const storyText = {
  intro: ['У меня есть', 'кое-что', 'для тебя…'],
  name: 'Ангелина',
  quote: [
    'В каждом красивом фильме есть моменты, которые хочется пересматривать',
    'Возможно, этот момент станет одним из них',
  ],
  message: [
    'Иногда не нужен особенный повод, чтобы сделать чей-то день немного счастливее.',
    'Просто захотелось подарить тебе немного красоты, улыбок и приятных эмоций.',
    'Надеюсь, эти цветы поднимут тебе настроение.',
  ],
  finale: 'Пусть сегодня у тебя будет на один повод для улыбки больше',
  signature: 'С теплом ❤️',
};

// The film chapter uses its clip's actual end, or durationMs for its title card.
export const chapters = [
  { id: 'name', title: 'Имя', durationMs: 3100 },
  { id: 'intro', title: 'Вступление', durationMs: 6000 },
  { id: 'quote', title: 'Момент', durationMs: 9000 },
  { id: 'movie', title: 'Кино', durationMs: 9000 },
  { id: 'message', title: 'Послание', durationMs: 16500 },
  { id: 'bouquet', title: 'Финал', durationMs: 5000 },
] as const;

export type SceneId = typeof chapters[number]['id'];

export const movie = {
  startAt: 0,
  endAt: undefined as number | undefined,
};

export const fadeOutMs = 720;
