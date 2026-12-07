// Ukrainian translations (SCRUM-59), keyed by the English text used in the code.
// To add a text: write t('English text') in the code and add the line here.
// Placeholders in braces ({name}, {time}) must stay as they are.

export const uk = {
  // Welcome screen
  'Sign up': 'Зареєструватися',
  'Log in': 'Увійти',
  'By continuing, you agree to the': 'Продовжуючи, ви погоджуєтеся з',
  'Terms of Use': 'Умовами використання',
  and: 'і',
  'Privacy Policy': 'Політикою конфіденційності',
  'Change language to {language}': 'Змінити мову на {language}',

  // Sign up and log in
  'Use {email}': 'Використати {email}',
  'use latin letters only (a-z), switch your keyboard to english.':
    'лише латинські літери (a-z), перемкніть клавіатуру на англійську.',
  'this email is already in use.': 'ця пошта вже використовується.',
  'new account sign up is turned off in supabase. enable “allow new users to sign up” in auth settings.':
    'реєстрацію нових акаунтів вимкнено в supabase. увімкніть «allow new users to sign up» у налаштуваннях auth.',
  'the email provider is turned off in supabase. enable it in auth settings.':
    'вхід через пошту вимкнено в supabase. увімкніть його в налаштуваннях auth.',
  'email or password does not match.': 'пошта або пароль не підходять.',
  'choose a stronger password and try again.': 'оберіть надійніший пароль і спробуйте ще раз.',
  'enter a valid email address.': 'введіть правильну адресу пошти.',
  'supabase could not save this account. check your database triggers and auth logs.':
    'supabase не зміг зберегти акаунт. перевірте тригери бази і логи auth.',
  'too many attempts. wait a little and try again.': 'забагато спроб. зачекайте трохи і спробуйте ще раз.',
  'could not create your account. please try again.': 'не вдалося створити акаунт. спробуйте ще раз.',
  'could not log in. check your details and try again.': 'не вдалося увійти. перевірте дані і спробуйте ще раз.',
  'nickname is required.': 'введіть нікнейм.',
  'email is required.': 'введіть пошту.',
  'password is required.': 'введіть пароль.',
  'use at least 8 characters and 1 number.': 'щонайменше 8 символів і 1 цифра.',
  'please repeat your password.': 'повторіть пароль.',
  'passwords do not match.': 'паролі не збігаються.',
  'accept the terms to continue.': 'щоб продовжити, прийміть умови.',
  'email confirmation is on. turn off “confirm email” in supabase to sign up without verification.':
    'увімкнено підтвердження пошти. вимкніть «confirm email» у supabase, щоб реєструватися без підтвердження.',
  'could not connect. check your internet and try again.':
    'немає з’єднання. перевірте інтернет і спробуйте ще раз.',
  'Close dialog': 'Закрити вікно',
  'Go back': 'Назад',
  nickname: 'нікнейм',
  email: 'пошта',
  password: 'пароль',
  'at least 8 characters\nat least 1 digit (0-9)': 'щонайменше 8 символів\nщонайменше 1 цифра (0-9)',
  'repeat password': 'повторіть пароль',
  'I agree to the Terms of Use and Privacy Policy':
    'Я погоджуюся з Умовами використання і Політикою конфіденційності',
  'I agree to the': 'Я погоджуюся з',
  'Please wait': 'Зачекайте',
  'Create account': 'Створити акаунт',
  'working...': 'хвилинку…',
  next: 'далі',

  // Legal documents
  'Last updated: {date}': 'Оновлено: {date}',

  // Bottom tabs
  Challenges: 'Рейтинг',
  Home: 'Головна',
  Create: 'Створити',
  Messages: 'Повідомлення',
  Profile: 'Профіль',

  // Battle stages and categories
  Open: 'Відкрито',
  Voting: 'Голосування',
  Ended: 'Завершено',
  'Status: {status}': 'Статус: {status}',
  'Entries close in {time}': 'Подача закриється через {time}',
  'Open for entries': 'Подача робіт відкрита',
  'Voting ends in {time}': 'Голосування закінчиться через {time}',
  All: 'Усі',
  Sport: 'Спорт',
  Sports: 'Спорт',
  Photo: 'Фото',
  Art: 'Мистецтво',
  Music: 'Музика',
  Gaming: 'Ігри',
  Food: 'Їжа',
  Other: 'Інше',

  // Leaderboard
  '{name} avatar': 'Аватар {name}',
  'Could not load the leaderboard. Please try again later.':
    'Не вдалося завантажити рейтинг. Спробуйте пізніше.',
  Leaderboard: 'Рейтинг',
  'A little friendly competition': 'Трохи дружнього суперництва',
  'This week': 'Цей тиждень',
  'All time': 'Весь час',
  'Loading leaderboard…': 'Завантажуємо рейтинг…',
  'No active players yet.': 'Активних гравців поки немає.',
  You: 'Ви',
  'Loading your rank…': 'Завантажуємо ваше місце…',
  'Leaderboard unavailable': 'Рейтинг недоступний',
  'Active in the last 30 days': 'Активні за останні 30 днів',
  'Not on the active leaderboard': 'Немає в рейтингу активних',
  'Active players': 'Активні гравці',

  // Battles feed
  'Camera permission is needed to take a photo.': 'Щоб зробити фото, дайте доступ до камери.',
  'Media library permission is needed to choose a photo or video.':
    'Щоб вибрати фото чи відео, дайте доступ до галереї.',
  'Entries are closed. This battle is already in voting.':
    'Подачу закрито. У цьому батлі вже йде голосування.',
  'Could not upload your entry. Please try again.': 'Не вдалося завантажити роботу. Спробуйте ще раз.',
  Battles: 'Батли',
  Live: 'Активні',
  Mine: 'Мої',
  '{filter} battles': 'Батли: {filter}',
  'Created by {name}': 'Створив {name}',
  'Entry submitted for {title}': 'Роботу подано в батл {title}',
  'Join {title}': 'Приєднатися до {title}',
  'Entry submitted': 'Роботу подано',
  'Join this battle': 'Приєднатися до батлу',
  'You’re in': 'Ви берете участь',
  'No live battles': 'Активних батлів немає',
  'Create a battle or check back later.': 'Створіть батл або загляньте пізніше.',
  'No completed battles': 'Завершених батлів немає',
  'Final results will appear here after voting closes.':
    'Результати з’являться тут після закінчення голосування.',
  'Your Mine is empty': 'У «Моїх» поки порожньо',
  'Pin battles you want to find quickly, or create your own.':
    'Закріпіть батли, які хочете швидко знаходити, або створіть свій.',
  'Cancel joining battle': 'Скасувати участь',
  'Add your entry': 'Додайте свою роботу',
  'Take a photo': 'Зробити фото',
  Camera: 'Камера',
  'Choose from gallery': 'Вибрати з галереї',
  'Photo or video from gallery': 'Фото чи відео з галереї',
  'Players’ entries': 'Роботи гравців',
  'Voting starts when entries close': 'Голосування почнеться після закриття подачі',
  'Showing {count} recent entries': 'Показано {count} останні роботи',
  'Like the entry by {name}': 'Лайк роботі {name}',
  'Dislike the entry by {name}': 'Дизлайк роботі {name}',
  'Couldn’t save vote': 'Не вдалося зберегти голос',
  'Created by you': 'Створили ви',
  Score: 'Рахунок',
  'Nobody submitted an entry, so there is no winner.': 'Ніхто не подав роботу, тож переможця немає.',
  'Nobody voted, so there is no winner.': 'Ніхто не голосував, тож переможця немає.',
  'Battle results': 'Результати батлу',
  'Shared win': 'Спільна перемога',
  Winner: 'Переможець',
  you: 'ви',
  'Unpin battle': 'Відкріпити батл',
  'Pin battle': 'Закріпити батл',

  // Battle cards (SCRUM-54)
  'Media preview': 'Попередній перегляд',
  'Submit your best shot or clip before entries close and earn community votes.':
    'Подайте найкраще фото чи відео до закриття подачі і збирайте голоси спільноти.',
  'Entries are locked. Swipe through submissions and vote for the best one.':
    'Подачу закрито. Гортайте роботи і голосуйте за найкращу.',
  'Voting has wrapped up. Check out the winning entry and final standings.':
    'Голосування завершено. Погляньте на роботу-переможця і підсумкові місця.',
  Leader: 'Лідер',
  'Host: {name}': 'Організатор: {name}',
  'Show less': 'Згорнути',
  'Show more': 'Показати більше',
  'show less': 'згорнути',
  'more......': 'більше...',
  In: 'Ви в грі',
  'Could not read the selected media file.': 'Не вдалося прочитати вибраний файл.',
  'Selected media file is unavailable or corrupted.': 'Вибраний файл недоступний або пошкоджений.',
  'Selected file did not return valid image or video data.': 'Вибраний файл не схожий на фото чи відео.',

  // Password reset (SCRUM-63)
  'forgot password?': 'забули пароль?',
  'Reset password': 'Відновлення пароля',
  'New password': 'Новий пароль',
  'Enter the email of your account. We will send a code to reset the password.':
    'Введіть пошту свого акаунта. Ми надішлемо код, щоб змінити пароль.',
  'Type the code from the letter sent to {email}. You can also just open the link in the letter on this phone.':
    'Введіть код з листа, надісланого на {email}. Або просто відкрийте посилання з листа на цьому телефоні.',
  'Code from the letter': 'Код з листа',
  'Send the letter again': 'Надіслати лист ще раз',
  'Come up with a new password for your account.': 'Придумайте новий пароль для свого акаунта.',
  'Send code': 'Надіслати код',
  'Check code': 'Перевірити код',
  'Save new password': 'Зберегти новий пароль',
  'If this email has an account, we sent a letter with a code to it.':
    'Якщо з цією поштою є акаунт, ми надіслали на неї лист із кодом.',
  'Could not send the letter. Please try again.': 'Не вдалося надіслати лист. Спробуйте ще раз.',
  'Enter the code from the letter.': 'Введіть код з листа.',
  'The code is wrong or has expired.': 'Код неправильний або застарів.',
  'This link has expired. Ask for a new code.': 'Посилання застаріло. Попросіть новий код.',
  'The new password must be different from the old one.': 'Новий пароль має відрізнятися від старого.',
  'Could not save the new password. Ask for a new code and try again.':
    'Не вдалося зберегти новий пароль. Попросіть новий код і спробуйте ще раз.',
  // Delete account (SCRUM-64)
  'Delete account': 'Видалити акаунт',
  'Delete your account?': 'Видалити акаунт?',
  'Your profile, battles, entries, votes, messages and photos will be deleted forever. This cannot be undone.':
    'Ваш профіль, батли, роботи, голоси, повідомлення і фото буде видалено назавжди. Скасувати це неможливо.',
  'Yes, delete forever': 'Так, видалити назавжди',
  'Deleting…': 'Видаляємо…',
  Cancel: 'Скасувати',
  'Could not delete the account. Check your connection and try again.':
    'Не вдалося видалити акаунт. Перевірте з’єднання і спробуйте ще раз.',

  // Messages
  'Could not load messages. Check your connection and try again.':
    'Не вдалося завантажити повідомлення. Перевірте з’єднання і спробуйте ще раз.',
  'Sign in to view and send messages.': 'Увійдіть, щоб читати і надсилати повідомлення.',
  'Could not verify your account. Please sign in again.':
    'Не вдалося перевірити акаунт. Увійдіть ще раз.',
  'Could not load this conversation. Check your connection and try again.':
    'Не вдалося завантажити розмову. Перевірте з’єднання і спробуйте ще раз.',
  'Messages loaded, but unread status could not be updated.':
    'Повідомлення завантажено, але не вдалося позначити їх прочитаними.',
  'Message could not be sent. Please try again.': 'Не вдалося надіслати повідомлення. Спробуйте ще раз.',
  'Back to messages': 'Назад до повідомлень',
  'Direct messages': 'Особисті повідомлення',
  'Loading conversation…': 'Завантажуємо розмову…',
  'Send a message to start the conversation.': 'Напишіть повідомлення, щоб почати розмову.',
  'Write a message': 'Написати повідомлення',
  'Write a message...': 'Напишіть повідомлення...',
  'Send message': 'Надіслати',
  'Keep the conversation going': 'Продовжуйте спілкування',
  'Search messages': 'Пошук повідомлень',
  'Search conversations': 'Пошук розмов',
  Unread: 'Непрочитані',
  'Loading players and conversations…': 'Завантажуємо гравців і розмови…',
  'Try again': 'Спробувати ще раз',
  'No other players have joined yet.': 'Інших гравців поки немає.',
  'You have no unread messages.': 'Непрочитаних повідомлень немає.',
  'No players match your search.': 'За вашим пошуком нікого не знайдено.',
  'Open chat with {name}': 'Відкрити чат з {name}',
  'Start a conversation': 'Почніть розмову',

  // Profile
  'Could not load your battle stats.': 'Не вдалося завантажити вашу статистику.',
  'First entry': 'Перша робота',
  'First vote': 'Перший голос',
  'First like': 'Перший лайк',
  'First win': 'Перша перемога',
  '5 entries': '5 робіт',
  '10 votes': '10 голосів',
  '10 likes': '10 лайків',
  '3 wins': '3 перемоги',
  '25 points': '25 балів',
  '100 points': '100 балів',
  'Change profile avatar': 'Змінити аватар',
  'Change photo': 'Змінити фото',
  'Open settings': 'Відкрити налаштування',
  'Battle points': 'Бали за батли',
  '+3 for a win · +1 when an entry gets a like · −1 for last place':
    '+3 за перемогу · +1, коли робота отримує лайк · −1 за останнє місце',
  Entries: 'Роботи',
  'Votes cast': 'Голоси',
  Wins: 'Перемоги',
  Achievements: 'Досягнення',
  '{unlocked} of {total} unlocked': 'Відкрито {unlocked} з {total}',
  'Loading your battle stats…': 'Завантажуємо вашу статистику…',
  'Pinned photos': 'Закріплені фото',
  'Photo collection': 'Колекція фото',
  'Your best moments, on display': 'Ваші найкращі моменти на виду',
  'Pin your favorite entry photos here when they’re ready to share.':
    'Закріплюйте тут улюблені фото робіт, коли захочете ними поділитися.',
  'Close photo menu': 'Закрити меню фото',
  'Profile photo': 'Фото профілю',
  'Choose new photo from gallery': 'Вибрати нове фото з галереї',
  'Remove photo': 'Видалити фото',
  unlocked: 'відкрито',
  locked: 'закрито',

  // Settings
  'Could not load saved preferences. You can still update them.':
    'Не вдалося завантажити збережені налаштування. Ви все одно можете їх змінити.',
  'Could not save this preference. Please try again.': 'Не вдалося зберегти налаштування. Спробуйте ще раз.',
  'Enter a player name before saving.': 'Введіть ім’я гравця перед збереженням.',
  'Your name was saved, but some local battle data could not be moved.':
    'Ім’я збережено, але частину локальних даних батлів не вдалося перенести.',
  'Player name saved to your account.': 'Ім’я гравця збережено в акаунті.',
  'Could not save your player name. Please try again.': 'Не вдалося зберегти ім’я. Спробуйте ще раз.',
  'Profile tags saved.': 'Теги профілю збережено.',
  'Profile tags cleared.': 'Теги профілю очищено.',
  'Could not save your profile tags. Please try again.': 'Не вдалося зберегти теги. Спробуйте ще раз.',
  'Could not log out. Please try again.': 'Не вдалося вийти. Спробуйте ще раз.',
  'The language changed, but could not be saved for the next launch.':
    'Мову змінено, але не вдалося зберегти її до наступного запуску.',
  'Could not save your appearance preference. Please try again.':
    'Не вдалося зберегти тему. Спробуйте ще раз.',
  'Back to profile': 'Назад до профілю',
  Settings: 'Налаштування',
  'Make your space feel like yours': 'Налаштуйте все під себе',
  Language: 'Мова',
  'Choose the language of the app': 'Оберіть мову застосунку',
  Appearance: 'Вигляд',
  'Dark theme': 'Темна тема',
  'Black and orange; switch off for blue and white': 'Чорна з помаранчевим; вимкніть для синьо-білої',
  'Your account': 'Ваш акаунт',
  'Player name': 'Ім’я гравця',
  'Your player name': 'Ваше ім’я гравця',
  'Save player name': 'Зберегти ім’я гравця',
  'Saving…': 'Зберігаємо…',
  'Save name': 'Зберегти ім’я',
  'Profile tags': 'Теги профілю',
  '#your tag': '#ваш тег',
  'Save profile tags': 'Зберегти теги профілю',
  'Save tags': 'Зберегти теги',
  Preferences: 'Інше',
  'Challenge notifications': 'Сповіщення про батли',
  'Keep challenge updates enabled': 'Отримувати новини про батли',
  'Sound effects': 'Звукові ефекти',
  'Play sounds during battles': 'Звуки під час батлів',
  'Log out': 'Вийти',
  'Logging out…': 'Виходимо…',

  // Create battle
  'Battle media storage is missing. Run the battles migration in your Supabase project, then try again.':
    'Немає сховища для фото батлів. Запустіть міграцію батлів у Supabase і спробуйте ще раз.',
  'Could not create the battle. Please check your connection and try again.':
    'Не вдалося створити батл. Перевірте з’єднання і спробуйте ще раз.',
  'Creating Battle': 'Створення батлу',
  Title: 'Назва',
  'Battle title': 'Назва батлу',
  'enter your title': 'введіть назву',
  Category: 'Категорія',
  'Other category': 'Своя категорія',
  'enter your category': 'введіть категорію',
  'Add your photo or video': 'Додайте фото або відео',
  Gallery: 'Галерея',
  'Remove media': 'Прибрати фото',
  'Runs for': 'Триває',
  'Battle duration': 'Тривалість батлу',
  'Create battle': 'Створити батл',
  'Creating…': 'Створюємо…',
} as const satisfies Record<string, string>;

export type TranslationKey = keyof typeof uk;
