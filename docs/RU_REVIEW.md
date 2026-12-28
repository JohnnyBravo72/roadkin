# Russian texts to check

For a native Russian speaker. RoadKin is a phone app for motorcycle riders: they post rides others can join ("ride-outs"), do GPS quests, find rider-friendly stops and garages, and can call for help (SOS). Riders add the riders they know as friends («Друзья»).

The Russian was written by the developer, not a native speaker. Please check the texts below: is each one natural, correct and clear? Write your version in the last column, or "OK". Everything not listed here also deserves a quick read: all texts are in `src/i18n/ru.json`, and screenshots of every screen can be made on request. When the review is done, the developer updates `ru.json` and deletes this file.

## Already decided (no need to change)

- Informal «ты» everywhere, like the Latvian «tu».
- Friends are «Друзья» (the app used the English word "Kin" until December 2026); adding one is «Добавить в друзья». A name stays in the nominative, so the texts read «{{name}} теперь у тебя в друзьях», «Удалить {{name}} из друзей».
- Terms: ride-out «Выезд», the Ride tab «Поездка», the Pitstop tab «Пит-стоп» (was «Apex» until 8 Dec 2026, D52), rider «райдер», nickname (`handle` in the code) «ник», without @ (28 Dec 2026), quests «Квесты».
- «Кто может меня найти», the confirmation word «УДАЛИТЬ», and in emails «Код действует 1 час. Никому его не сообщай.»

## Things to know while reading

- `{{name}}`, `{{email}}`, `{{date}}` and similar are filled in by the app. A name always comes in unchanged (nominative), so the texts try to keep `{{name}}` as the subject of the sentence. `{{date}}` comes out like «11 декабря».
- Russian past tense shows gender («забыл / забыла»), and the app doesn't know the rider's gender. The texts avoid it on purpose (for example «Не помнишь пароль?» instead of «Забыл пароль?»). If a sentence sounds unnatural because of that, please suggest a neutral alternative.
- Headings are shown in capital letters.

## Questions

| # | Where | English | Russian now | Question | Your version |
|---|---|---|---|---|---|
| 1 | Profile card | Only you and your friends see your profile | Твой профиль видят только ты и твои друзья | | |
| 2 | Privacy › My profile, option | Me and my friends / Riders you've added as friends see your name, photo and motorcycle. | Я и мои друзья / Твои друзья видят твоё имя, фото и мотоцикл. | | |
| 3 | Privacy › My quests and badges, option | My friends / Riders you've added as friends | Мои друзья / Райдеры из твоего списка друзей | | |
| 4 | Intro, quests | …and challenge your friends. Never for speed. | …и бросай вызов своим друзьям. Никогда не на скорость. | "Never for speed" is a safety rule: is it clear that quests never reward speed? | |
| 5 | Friends screen intro | Friends are riders you know… | Друзья — это райдеры, которых ты знаешь. Вы видите имя, фото и мотоцикл друг друга… | Reads well? | |
| 6 | Friends: invite, answer, remove | {{name}} invited you to be friends / You and {{name}} are now friends. / Remove {{name}} from your friends / You and {{name}} are no longer friends. | {{name}} приглашает тебя в друзья / {{name}} теперь у тебя в друзьях. / Удалить {{name}} из друзей / {{name}} больше не у тебя в друзьях. | The name stays nominative (the screen reader says «Удалить Анна из друзей»). Natural enough? | |
| 7 | Friends list | Friends since 11 December / No friends yet. Invite a rider you know. | В друзьях с 11 декабря / В друзьях пока никого. Пригласи знакомого райдера. | | |
| 8 | Friend invite, sent in a chat | Let's be friends on RoadKin: {{link}} Or type this code in Home › Friends: {{code}} | Давай дружить в RoadKin: {{link}} Или введи этот код в разделе Главная › Друзья: {{code}} | Natural in a chat? | |
| 9 | Friend invite, done button | OK | Хорошо | Or «ОК», «Понятно»? | |
| 10 | Sign in | Forgot password? | Не помнишь пароль? | Gender-neutral on purpose: OK? | |
| 11 | Sign in | New rider? | Впервые в RoadKin? | Same | |
| 12 | Sign in, error | Signed up with Google? Continue with Google instead. | Аккаунт создан через Google? Тогда продолжи с Google. | | |
| 13 | Account | Signed in as {{email}} / Signed out. | Вход выполнен: {{email}} / Выход выполнен. | A bit formal? | |
| 14 | Everywhere | Email (field and text) | E-mail | Or «Эл. почта», «Почта»? | |
| 15 | Everywhere | Account | Аккаунт | Or «учётная запись»? | |
| 16 | Everywhere | Garages (motorcycle workshops) | Сервисы | Or «мастерские», «мотосервисы»? | |
| 17 | Sign in | Made for riders | Создано для мотоциклистов | From the prototype. Or «для райдеров»? | |
| 18 | Sign in, big heading | Find your road. Find your kin. | Найди свою дорогу. Найди своих — kin. | From the prototype: works? | |
| 19 | Intro | Ride together | Едем вместе | | |
| 20 | Intro | Riders nearby can ask to join. | Райдеры рядом могут попроситься с тобой. | | |
| 21 | Intro | Ride prepared | Всё для дороги | Gender-neutral on purpose («Будь готов» has gender) | |
| 22 | SOS | Hold to call for help | Удерживай, чтобы позвать на помощь | Safety text: clear? | |
| 23 | SOS, screen reader | SOS, get help | SOS, вызвать помощь | | |
| 24 | SOS | RoadKin adds help from riders and garages. It never replaces emergency services. | RoadKin добавляет помощь райдеров и сервисов, но никогда не заменяет экстренные службы. | Safety text: clear? | |
| 25 | Profile | For example: adventure tourer 1250 | Например: туристический эндуро 1250 | The usual Russian name for this kind of motorcycle? | |
| 26 | Profile | Range on a full tank | Запас хода на полном баке | | |
| 27 | Profile | Signed-in riders (who sees my profile) | Райдеры с аккаунтом | | |
| 28 | Profile, photo | Before it leaves your phone, we make it a 512 × 512 square and remove its location and camera details. | Ещё до отправки с телефона мы обрезаем фото до квадрата 512 × 512 и удаляем из него данные о месте съёмки и камере. | | |
| 29 | Delete account | anything else you've added to RoadKin | все остальные твои данные в RoadKin | | |
| 30 | Delete account | Capitals don't matter. | Регистр букв не важен. | Too technical? | |
| 31 | Parts not built yet (a tag on each card) | Soon | Скоро | | |
| 32 | Offline bar | You're offline | Нет сети | | |
| 33 | App update | A new version of RoadKin is ready. / Reload | Готова новая версия RoadKin. / Обновить | | |
| 34 | Screen reader | Main (menu) / Intro steps | Основное меню / Шаги знакомства | | |
| 35 | Email subjects (123456 is the code) | 123456 is your RoadKin sign-up code / … sign-in code / … password reset code | 123456 — твой код регистрации в RoadKin / 123456 — твой код для входа в RoadKin / 123456 — твой код для сброса пароля RoadKin | The code must come first (Gmail then offers "Copy code"). Natural? | |
| 36 | Email, every code | Didn't ask for this? Ignore this email. | Письмо пришло по ошибке? Просто не обращай на него внимания. | Gender-neutral on purpose («Не запрашивал код?» has gender) | |
| 37 | Email, password reset | Didn't ask for this? Ignore this email: your password stays the same. | Письмо пришло по ошибке? Просто не обращай на него внимания: пароль останется прежним. | | |
| 38 | Email footer | Made for riders / Sent automatically: this address was entered in RoadKin. | Создано для мотоциклистов / Отправлено автоматически: этот адрес ввели в RoadKin. | | |
| 39 | Friends, sections | My friends · Requests · Find | Мои друзья · Запросы · Поиск | Short enough for three tabs on a phone? | |
| 40 | Friends › Requests | Waiting for you / Sent by you / Sent 6 December / Withdraw | Ждут твоего ответа / Отправленные тобой / Отправлен 6 декабря / Отозвать | | |
| 41 | Friends › Requests, after Decline | Declined. {{name}} isn't told. | Отклонено. {{name}} об этом не узнает. | The sender is never told: is that clear? | |
| 42 | Home, Friends row (screen reader) | Friends, 1 request / 3 requests / 5 requests | Друзья, 1 запрос / 3 запроса / 5 запросов | | |
| 43 | Friends › Find | Name or @handle / Riders who chose Everyone can be found by name. Anyone else only by their full @handle. / No rider found. Try their full @handle. | Имя или @ник / Райдеров, выбравших «Все», можно найти по имени. Остальных — только по полному @нику. / Райдер не найден. Попробуй полный @ник. | | |
| 44 | Friends › Find | Riders you've ridden with | Райдеры из твоих поездок | | |
| 45 | Rider screen | {{name}} asked to be your friend. / Request sent / Your request stays open for 30 days. / You're friends | {{name}} хочет добавить тебя в друзья. / Запрос отправлен / Твой запрос действует 30 дней. / Вы друзья | | |
| 46 | Rider screen, messages | Request sent to {{name}}. / Your request to {{name}} is withdrawn. / You can ask {{name}} again from {{date}}. | Запрос отправлен: {{name}}. / Запрос отозван: {{name}}. / Отправить запрос снова ({{name}}) можно с {{date}}. | The name stays nominative, so it comes after a colon or in brackets. Natural enough? | |
| 47 | Rider screen, Block sheet | Block {{name}}? / They can't find you, open your profile or your rides, or send you requests. If you're friends, that ends. They aren't told. | Заблокировать: {{name}}? / Этот райдер не сможет найти тебя, открыть твой профиль или поездки и отправить тебе запрос. Если вы друзья, дружба закончится. Ему об этом не сообщат. | «Он / ему» follows the word «райдер», not the person's gender: OK, or better without it? | |
| 48 | Block and Unblock, messages | {{name}} is blocked. / {{name}} is unblocked. / You blocked this rider. They can't find you or send you requests. | Блокировка включена: {{name}}. / {{name}}: блокировка снята. / Этот райдер заблокирован: он не может найти тебя или отправить тебе запрос. | Gender-neutral on purpose («Ты заблокировал» has gender) | |
| 49 | Settings › Privacy › Blocked riders | Blocked riders / You haven't blocked anyone. / Blocked 6 December | Заблокированные райдеры / В блоке никого нет. / Дата блокировки: 6 декабря | | |
| 50 | Friends › My QR | My QR / Let a rider scan this, or send them your link. They can then ask to be your friend. / Share my link | Мой QR / Покажи этот код или поделись ссылкой, и другой райдер сможет отправить тебе запрос в друзья. / Поделиться ссылкой | | |
| 51 | Friends › My QR, the message someone receives | Add me as a friend on RoadKin: {{link}} | Добавь меня в друзья в RoadKin: {{link}} | Twice «в»: fine in a message? | |
| 52 | Friends › My QR, Reset | Reset my link / Reset your link? / You get a new QR and link. The old ones stop working for everyone. Your friends stay your friends. | Сменить ссылку / Сменить ссылку? / У тебя будут новые QR и ссылка. Старые перестанут работать для всех. Друзья останутся друзьями. | | |
| 53 | Friends › My QR, with "Nobody" chosen in Who can find me | You chose Nobody in “Who can find me”, so your QR and link wouldn't work. | В разделе «Кто может меня найти» выбрано «Никто», поэтому твои QR и ссылка не сработают. | Gender-neutral on purpose | |
| 54 | Friends › Scan | Scan / Scan a QR / Point the camera at a rider's QR in RoadKin. The picture stays on your phone. / That isn't a RoadKin rider's QR. | Сканировать / Сканировать QR / Наведи камеру на QR райдера в RoadKin. Изображение остаётся на твоём телефоне. / Это не QR райдера RoadKin. | | |
| 55 | Friends › Scan, the camera is blocked | RoadKin isn't allowed to use the camera. / Android: in Chrome, open Settings › Site settings › Camera and allow {{site}}. / iPhone: open Settings › Apps › Safari › Camera and choose Allow. Then open RoadKin again. | RoadKin не разрешено использовать камеру. / Android: в Chrome открой Настройки › Настройки сайтов › Камера и разреши {{site}}. / iPhone: открой Настройки › Приложения › Safari › Камера и выбери «Разрешить». Потом открой RoadKin снова. | Do the menu names match a Russian phone? | |
| 56 | A rider's link opened before signing in | Sign in to see the rider whose link you opened. It waits here until you do. | Войди, чтобы увидеть райдера, чья ссылка открыта. Она подождёт тебя здесь. | Gender-neutral on purpose | |

The email texts live at the top of `supabase/templates/*.html` (the `ru` lines) and the subjects in `supabase/config.jsonc`; screenshots of every email are in `test-results/email-previews/` after `npm run email-previews` (see `supabase/templates/README.md`). After a change there, the developer also updates the Supabase dashboard.
