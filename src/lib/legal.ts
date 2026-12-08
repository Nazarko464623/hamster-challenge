// Texts of the legal documents shown in the app (Terms of Use and Privacy Policy).
// When a document changes, update LEGAL_VERSION and the date: the version a player
// accepted is saved in their account at sign up.

import type { Language } from '@/lib/i18n';

export const LEGAL_VERSION = '2026-12-07';
export const LEGAL_UPDATED = '7 December 2026';
export const LEGAL_UPDATED_UK = '7 грудня 2026';
export const PROJECT_URL = 'https://github.com/Nazarko464623/hamster-challenge';

export type LegalSection = {
  title: string;
  paragraphs: string[];
};

export type LegalDocument = {
  title: string;
  intro: string;
  sections: LegalSection[];
};

export const TERMS_OF_USE: LegalDocument = {
  title: 'Terms of Use',
  intro:
    'These Terms of Use are a public offer to use the Hamster Challenge app. By creating an account you accept them in full. If you do not agree, please do not use the app.',
  sections: [
    {
      title: '1. About the app',
      paragraphs: [
        'Hamster Challenge is a free app where players create battles, submit photos of their results and vote for the best entries.',
        'The app is developed by a student team of Lviv Polytechnic National University as a study project. It is provided "as is", may change, and may be stopped at any time.',
      ],
    },
    {
      title: '2. Your account',
      paragraphs: [
        'You must be at least 14 years old to create an account. If you are under 18, use the app with the consent of a parent or guardian.',
        'Give a real email address and keep your password secret. You are responsible for everything done from your account.',
        'One person, one account. Accounts created to cheat in votes may be deleted.',
      ],
    },
    {
      title: '3. Battles and voting',
      paragraphs: [
        'A battle has three stages: open (players submit entries and vote), voting (entries are closed and voting continues for 24 hours) and ended (the winners are decided).',
        'Players can like or dislike any other player’s entry, change or remove their vote until the battle ends, but cannot vote for their own entry. Results are final once the battle ends.',
        'Players earn 3 points for a win, 1 point for receiving at least one like, and lose 1 point for last place. Battles have no money prizes; points and ranks have no monetary value.',
      ],
    },
    {
      title: '4. Community rules',
      paragraphs: [
        'Upload only photos you took yourself or have the right to share.',
        'Do not post content that is violent, sexual, hateful, insulting, or that shows other people without their consent.',
        'Do not spam, harass other players in messages, or try to break or overload the app.',
        'Propaganda of aggression against Ukraine and symbols of aggressor states are not allowed.',
      ],
    },
    {
      title: '5. Your content',
      paragraphs: [
        'You keep the rights to the photos you upload. By submitting an entry you allow the app to show it to other players in battles, the feed and results.',
        'Battle entries are visible to everyone who opens the battle. Do not upload anything you want to keep private.',
      ],
    },
    {
      title: '6. Breaking the rules',
      paragraphs: [
        'The team may remove content and limit or delete accounts that break these Terms, without prior notice.',
        'Players can report content and block other players. Moderators review reports and can give a warning, or ban an account for 24 hours, 7 days or for good. Content reported as 18+ is hidden at once, and an account reported for 18+ content by several players is blocked automatically until a moderator reviews it.',
      ],
    },
    {
      title: '7. Liability',
      paragraphs: [
        'The team is not responsible for content posted by players, for losses caused by the app being unavailable, or for the loss of data you did not keep elsewhere.',
      ],
    },
    {
      title: '8. Changes and contact',
      paragraphs: [
        'These Terms may be updated. The date of the current version is shown at the top. If you keep using the app after a change, you accept the new version.',
        `These Terms are governed by the law of Ukraine. Questions and complaints: ${PROJECT_URL}`,
      ],
    },
  ],
};

export const PRIVACY_POLICY: LegalDocument = {
  title: 'Privacy Policy',
  intro:
    'This policy explains what data Hamster Challenge collects, why, and what you can do about it. It follows the Law of Ukraine "On Personal Data Protection".',
  sections: [
    {
      title: '1. What we collect',
      paragraphs: [
        'Account: your email address, nickname and password. The password is stored only in encrypted (hashed) form; nobody in the team can read it.',
        'Activity: battles you create or join, photos you submit, your votes and the direct messages you send to other players.',
        'On your device: app settings such as theme and language, along with your pinned battles and entry media references, are stored only on your phone.',
        'We do not collect your location, contacts or payment details, and we do not use advertising trackers.',
      ],
    },
    {
      title: '2. Why we use it',
      paragraphs: [
        'To create your account and let you log in.',
        'To run battles: show entries, count votes and decide winners.',
        'To deliver messages between players.',
        'To keep the app safe and to remove content that breaks the Terms of Use.',
        'Moderation: the app keeps a log of actions (for example "created a battle", "voted", "sent a message to a player", "reported", "blocked"). The log never contains the text of your messages. Only the team’s moderators can see it, and it is kept for 90 days.',
        'Reports: when you report something, moderators see your nickname, the report and the reported content. A reported direct message becomes visible to moderators; other messages do not.',
      ],
    },
    {
      title: '3. Who can see your data',
      paragraphs: [
        'Other players see your nickname, your battle entries and your results. Your email address is never shown to other players.',
        'Direct messages are visible only to you and the player you are talking to.',
        'Data is stored with Supabase, the service that hosts the app\'s database and files. We do not sell or give your data to anyone else, except when required by law.',
      ],
    },
    {
      title: '4. How long we keep it',
      paragraphs: [
        'We keep your data while your account exists. When an account is deleted, its profile, entries, votes and messages are deleted too.',
        'The moderation log is kept for 90 days. Warnings and bans are kept while the account exists.',
      ],
    },
    {
      title: '5. Your rights',
      paragraphs: [
        'You can ask to see the data we have about you or to correct it. You can delete your account and all its data yourself in Settings → Delete account.',
        'You can change your nickname at any time in Settings.',
        `To use these rights, contact the team: ${PROJECT_URL}`,
      ],
    },
    {
      title: '6. Children',
      paragraphs: [
        'The app is not meant for children under 14. If you believe a child under 14 has created an account, contact us and we will delete it.',
      ],
    },
    {
      title: '7. Changes',
      paragraphs: [
        'If this policy changes, we will update the date at the top and, for important changes, ask you to accept it again.',
      ],
    },
  ],
};

// Ukrainian versions (SCRUM-59). Same rules as the English ones above: when one changes,
// change the other too.

export const TERMS_OF_USE_UK: LegalDocument = {
  title: 'Умови використання',
  intro:
    'Ці Умови використання є публічною офертою на користування застосунком Hamster Challenge. Створюючи акаунт, ви приймаєте їх повністю. Якщо ви не згодні, будь ласка, не користуйтеся застосунком.',
  sections: [
    {
      title: '1. Про застосунок',
      paragraphs: [
        'Hamster Challenge це безкоштовний застосунок, де гравці створюють батли, подають фото своїх результатів і голосують за найкращі роботи.',
        'Застосунок розробляє студентська команда Національного університету «Львівська політехніка» як навчальний проєкт. Він надається «як є», може змінюватися і може бути зупинений у будь-який момент.',
      ],
    },
    {
      title: '2. Ваш акаунт',
      paragraphs: [
        'Щоб створити акаунт, вам має бути щонайменше 14 років. Якщо вам менше 18, користуйтеся застосунком за згодою батьків або опікунів.',
        'Вказуйте справжню електронну пошту і тримайте пароль у таємниці. Ви відповідаєте за все, що робиться з вашого акаунта.',
        'Одна людина, один акаунт. Акаунти, створені для накрутки голосів, можуть бути видалені.',
      ],
    },
    {
      title: '3. Батли і голосування',
      paragraphs: [
        'Батл має три етапи: відкритий (гравці подають роботи), голосування (гравці голосують 24 години після закриття подачі) і завершений (визначається переможець).',
        'Під час голосування кожен гравець може поставити лайк або дизлайк роботі іншого гравця, змінити чи прибрати свій голос, але не може голосувати за власну роботу. Після завершення голосування результати остаточні.',
        'Гравці отримують 3 бали за перемогу, 1 бал за щонайменше один лайк і втрачають 1 бал за останнє місце. У батлах немає грошових призів; бали і місця не мають грошової цінності.',
      ],
    },
    {
      title: '4. Правила спільноти',
      paragraphs: [
        'Завантажуйте лише фото, які ви зробили самі або маєте право поширювати.',
        'Не публікуйте насильницький, сексуальний, образливий чи ненависницький вміст, а також фото інших людей без їхньої згоди.',
        'Не спамте, не ображайте інших гравців у повідомленнях і не намагайтеся зламати чи перевантажити застосунок.',
        'Пропаганда агресії проти України та символіка держав-агресорів заборонені.',
      ],
    },
    {
      title: '5. Ваш вміст',
      paragraphs: [
        'Права на завантажені фото залишаються за вами. Подаючи роботу, ви дозволяєте застосунку показувати її іншим гравцям у батлах, стрічці та результатах.',
        'Роботи в батлі бачить кожен, хто відкриває батл. Не завантажуйте того, що хочете залишити приватним.',
      ],
    },
    {
      title: '6. Порушення правил',
      paragraphs: [
        'Команда може видаляти вміст і обмежувати або видаляти акаунти, що порушують ці Умови, без попередження.',
        'Гравці можуть скаржитися на вміст і блокувати інших гравців. Модератори розглядають скарги і можуть винести попередження або заблокувати акаунт на 24 години, 7 днів чи назавжди. Вміст зі скаргою «18+» ховається одразу, а акаунт, на який через 18+ поскаржилися кілька гравців, блокується автоматично до перевірки модератором.',
      ],
    },
    {
      title: '7. Відповідальність',
      paragraphs: [
        'Команда не відповідає за вміст, який публікують гравці, за збитки через недоступність застосунку чи за втрату даних, які ви ніде більше не зберігали.',
      ],
    },
    {
      title: '8. Зміни і контакти',
      paragraphs: [
        'Ці Умови можуть оновлюватися. Дата чинної версії вказана вгорі. Якщо ви продовжуєте користуватися застосунком після змін, ви приймаєте нову версію.',
        `Ці Умови регулюються законодавством України. Питання і скарги: ${PROJECT_URL}`,
      ],
    },
  ],
};

export const PRIVACY_POLICY_UK: LegalDocument = {
  title: 'Політика конфіденційності',
  intro:
    'Ця політика пояснює, які дані збирає Hamster Challenge, навіщо і що ви можете з цим зробити. Вона відповідає Закону України «Про захист персональних даних».',
  sections: [
    {
      title: '1. Що ми збираємо',
      paragraphs: [
        'Акаунт: вашу електронну пошту, нікнейм і пароль. Пароль зберігається лише в зашифрованому (хешованому) вигляді; ніхто в команді не може його прочитати.',
        'Активність: батли, які ви створюєте чи до яких приєднуєтеся, фото, які подаєте, ваші голоси та особисті повідомлення іншим гравцям.',
        'На вашому пристрої: налаштування застосунку, як-от тема, мова і закріплені батли, зберігаються лише на вашому телефоні.',
        'Ми не збираємо ваше місцезнаходження, контакти чи платіжні дані і не використовуємо рекламні трекери.',
      ],
    },
    {
      title: '2. Навіщо ми їх використовуємо',
      paragraphs: [
        'Щоб створити ваш акаунт і дати вам змогу входити.',
        'Щоб проводити батли: показувати роботи, рахувати голоси і визначати переможців.',
        'Щоб доставляти повідомлення між гравцями.',
        'Щоб застосунок був безпечним і щоб видаляти вміст, який порушує Умови використання.',
        'Модерація: застосунок веде журнал дій (наприклад, «створив батл», «проголосував», «написав гравцю», «поскаржився», «заблокував»). Текст ваших повідомлень у журнал не потрапляє. Журнал бачать лише модератори команди, і він зберігається 90 днів.',
        'Скарги: коли ви скаржитеся, модератори бачать ваш нікнейм, скаргу і вміст, на який скаржилися. Особисте повідомлення, на яке поскаржилися, стає видимим для модераторів; інші повідомлення ні.',
      ],
    },
    {
      title: '3. Хто бачить ваші дані',
      paragraphs: [
        'Інші гравці бачать ваш нікнейм, ваші роботи в батлах і ваші результати. Вашу електронну пошту інші гравці не бачать ніколи.',
        'Особисті повідомлення бачите лише ви і гравець, з яким ви листуєтеся.',
        'Дані зберігаються в Supabase, сервісі, де розміщені база даних і файли застосунку. Ми не продаємо і не передаємо ваші дані нікому іншому, крім випадків, передбачених законом.',
      ],
    },
    {
      title: '4. Як довго ми їх зберігаємо',
      paragraphs: [
        'Ми зберігаємо ваші дані, поки існує ваш акаунт. Коли акаунт видаляється, разом із ним видаляються профіль, роботи, голоси і повідомлення.',
        'Журнал модерації зберігається 90 днів. Попередження і бани зберігаються, поки існує акаунт.',
      ],
    },
    {
      title: '5. Ваші права',
      paragraphs: [
        'Ви можете попросити показати дані, які ми маємо про вас, або виправити їх. Видалити акаунт разом з усіма даними можна самостійно: Налаштування → Видалити акаунт.',
        'Нікнейм можна змінити будь-коли в Налаштуваннях.',
        `Щоб скористатися цими правами, зверніться до команди: ${PROJECT_URL}`,
      ],
    },
    {
      title: '6. Діти',
      paragraphs: [
        'Застосунок не призначений для дітей до 14 років. Якщо ви вважаєте, що дитина до 14 років створила акаунт, зверніться до нас, і ми його видалимо.',
      ],
    },
    {
      title: '7. Зміни',
      paragraphs: [
        'Якщо ця політика зміниться, ми оновимо дату вгорі, а про важливі зміни попросимо вас погодитися ще раз.',
      ],
    },
  ],
};

export function getLegalDocument(kind: 'terms' | 'privacy', language: Language): LegalDocument {
  if (kind === 'terms') {
    return language === 'uk' ? TERMS_OF_USE_UK : TERMS_OF_USE;
  }
  return language === 'uk' ? PRIVACY_POLICY_UK : PRIVACY_POLICY;
}

export function getLegalUpdated(language: Language) {
  return language === 'uk' ? LEGAL_UPDATED_UK : LEGAL_UPDATED;
}
