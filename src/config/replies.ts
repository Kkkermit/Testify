import { type BotLanguage } from "@config/languages";

/** The replies any command can give before or instead of its own, in each language; `{name}` is filled in. */

const en = {
	guildOnly: "This command only works inside a server.",
	nsfwOnly: "This command only works in age-restricted channels.",
	noLinks: "Links are not allowed in this server. Take the link out and try again.",
	youNeed: "You need these permissions: {permissions}",
	iNeed: "I need these permissions: {permissions}",
	iNeedIn: "I need these permissions in {channel}: {permissions}",
	cannotAnswerIn:
		"I did not run that, because I could not answer you in {channel}. I need these permissions there: {permissions}",
	pickSubcommand: "That command needs one of these after its name: {subcommands}.",
	paused: "{bot} is paused right now. The bot owner can resume it from the dashboard.",
	offHere: "That command is switched off in this server. Anybody with Manage Server can turn it back on.",
	featureOff: "{bot}'s owner has switched this part of the bot off, so it does not work in any server.",
	maintenanceTitle: "This command is under maintenance",
	maintenance:
		"The bot's owner has switched `/{name}` off for now. It may come back in the future, so try again later.",
	cooldown: "Slow down — try again in {time}.",
	ownerOnly: "This command is only for the bot owner. The attempt has been logged.",
	notYours: "Only the person who ran the command can use these buttons.",
	failureTitle: "That did not work",
	failureDoing: "doing that",
	failureRunning: "running {command}",
	failure:
		"Something broke on our side while {what} — nothing you did caused it. It has been reported, so try again in a moment.\n-# Still happening? Use `/bug-report` and quote **{reference}**.",
	serviceDown: "{service} is not answering right now, so that could not finish. Try again in a minute or two.",
	databaseDown: "I cannot reach my database right now, so that could not finish. Try again in a few minutes.",
	storageFull:
		"That could not be saved because the bot's database is full. The bot's owner has been told, so try again later.",
	blockedTitle: "You are blocked from {bot}",
	blocked:
		"The bot's owner has blocked your account, so {bot} no longer works for you, in this server or any other. Only `/delete-my-data` still does, to delete everything {bot} keeps about you, here or on the dashboard, and deleting it does not lift the block.",
	blockedReason: "Reason",
	blockedNoReason: "No reason was given.",
	blockedSince: "Blocked since",
	blockedUnknown: "Unknown",
	blockedMistake: "Think this is a mistake?",
	askOwner: "Contact the bot's owner.",
	askOne: "Contact {names}, the bot's owner.",
	askMany: "Contact {names}, the bot's owners.",
	askOnly: "Asking them is the only way to have the block lifted; server moderators and admins cannot lift it.",
	/** What goes between two sentences: a space, or nothing in Japanese. */
	sentenceGap: " ",
};

export type ReplyKey = keyof typeof en;

export const REPLIES: Record<BotLanguage, Record<ReplyKey, string>> = {
	en,
	de: {
		guildOnly: "Dieser Befehl funktioniert nur auf einem Server.",
		nsfwOnly: "Dieser Befehl funktioniert nur in altersbeschränkten Kanälen.",
		noLinks: "Links sind auf diesem Server nicht erlaubt. Entferne den Link und versuche es noch einmal.",
		youNeed: "Dir fehlen diese Berechtigungen: {permissions}",
		iNeed: "Mir fehlen diese Berechtigungen: {permissions}",
		iNeedIn: "In {channel} fehlen mir diese Berechtigungen: {permissions}",
		cannotAnswerIn:
			"Ich habe das nicht ausgeführt, weil ich dir in {channel} nicht antworten könnte. Dort fehlen mir diese Berechtigungen: {permissions}",
		pickSubcommand: "Dieser Befehl braucht nach seinem Namen eines davon: {subcommands}.",
		paused: "{bot} ist gerade pausiert. Der Bot-Betreiber kann ihn im Dashboard fortsetzen.",
		offHere:
			"Dieser Befehl ist auf diesem Server ausgeschaltet. Jeder mit „Server verwalten“ kann ihn wieder einschalten.",
		featureOff:
			"Der Besitzer von {bot} hat diesen Teil des Bots abgeschaltet, deshalb funktioniert er auf keinem Server.",
		maintenanceTitle: "Dieser Befehl wird gerade gewartet",
		maintenance:
			"Der Betreiber des Bots hat `/{name}` vorerst ausgeschaltet. Er kommt vielleicht wieder, also versuch es später noch einmal.",
		cooldown: "Langsam — versuch es in {time} noch einmal.",
		ownerOnly: "Dieser Befehl ist nur für den Betreiber des Bots. Der Versuch wurde protokolliert.",
		notYours: "Nur wer den Befehl ausgeführt hat, kann diese Schaltflächen benutzen.",
		failureTitle: "Das hat nicht geklappt",
		failureDoing: "dabei",
		failureRunning: "bei {command}",
		failure:
			"Bei uns ist {what} etwas kaputtgegangen — es lag nicht an dir. Es wurde gemeldet, also versuch es gleich noch einmal.\n-# Passiert es weiter? Nutze `/bug-report` und nenne **{reference}**.",
		serviceDown:
			"{service} antwortet gerade nicht, darum ließ sich das nicht abschließen. Versuch es in ein, zwei Minuten noch einmal.",
		databaseDown:
			"Ich erreiche meine Datenbank gerade nicht, darum ließ sich das nicht abschließen. Versuch es in ein paar Minuten noch einmal.",
		storageFull:
			"Das ließ sich nicht speichern, weil die Datenbank des Bots voll ist. Der Betreiber des Bots weiß Bescheid, also versuch es später noch einmal.",
		blockedTitle: "Du bist für {bot} gesperrt",
		blocked:
			"Der Betreiber des Bots hat dein Konto gesperrt, darum funktioniert {bot} für dich nicht mehr, weder auf diesem noch auf einem anderen Server. Nur `/delete-my-data` geht noch, um alles zu löschen, was {bot} über dich speichert, hier oder im Dashboard, und das Löschen hebt die Sperre nicht auf.",
		blockedReason: "Grund",
		blockedNoReason: "Es wurde kein Grund angegeben.",
		blockedSince: "Gesperrt seit",
		blockedUnknown: "Unbekannt",
		blockedMistake: "Hältst du das für einen Fehler?",
		askOwner: "Wende dich an den Betreiber des Bots.",
		askOne: "Wende dich an {names}, den Betreiber des Bots.",
		askMany: "Wende dich an {names}, die Betreiber des Bots.",
		askOnly: "Nur so lässt sich die Sperre aufheben; Moderatoren und Admins eines Servers können sie nicht aufheben.",
		sentenceGap: " ",
	},
	es: {
		guildOnly: "Este comando solo funciona dentro de un servidor.",
		nsfwOnly: "Este comando solo funciona en canales con restricción de edad.",
		noLinks: "No se permiten enlaces en este servidor. Quita el enlace e inténtalo de nuevo.",
		youNeed: "Necesitas estos permisos: {permissions}",
		iNeed: "Necesito estos permisos: {permissions}",
		iNeedIn: "Necesito estos permisos en {channel}: {permissions}",
		cannotAnswerIn:
			"No lo he ejecutado porque no podría responderte en {channel}. Allí necesito estos permisos: {permissions}",
		pickSubcommand: "Ese comando necesita una de estas opciones después de su nombre: {subcommands}.",
		paused: "{bot} está en pausa ahora mismo. El dueño del bot puede reanudarlo desde el panel.",
		offHere:
			"Ese comando está desactivado en este servidor. Cualquiera con Gestionar servidor puede volver a activarlo.",
		featureOff: "El propietario de {bot} ha desactivado esta parte del bot, así que no funciona en ningún servidor.",
		maintenanceTitle: "Este comando está en mantenimiento",
		maintenance:
			"El dueño del bot ha desactivado `/{name}` por ahora. Puede que vuelva más adelante, así que inténtalo de nuevo más tarde.",
		cooldown: "Más despacio: vuelve a intentarlo en {time}.",
		ownerOnly: "Este comando es solo para el dueño del bot. El intento ha quedado registrado.",
		notYours: "Solo quien usó el comando puede usar estos botones.",
		failureTitle: "Eso no funcionó",
		failureDoing: "al hacerlo",
		failureRunning: "al ejecutar {command}",
		failure:
			"Algo falló por nuestra parte {what}; no fue por nada que hicieras. Ya se ha informado, así que inténtalo de nuevo en un momento.\n-# ¿Sigue pasando? Usa `/bug-report` y cita **{reference}**.",
		serviceDown:
			"{service} no responde ahora mismo, así que no se pudo terminar. Inténtalo de nuevo en un par de minutos.",
		databaseDown:
			"Ahora mismo no puedo acceder a mi base de datos, así que no se pudo terminar. Inténtalo de nuevo en unos minutos.",
		storageFull:
			"No se pudo guardar porque la base de datos del bot está llena. El dueño del bot ya está avisado, así que inténtalo de nuevo más tarde.",
		blockedTitle: "Estás bloqueado en {bot}",
		blocked:
			"El dueño del bot ha bloqueado tu cuenta, así que {bot} ya no funciona para ti, ni en este servidor ni en ningún otro. Solo `/delete-my-data` sigue funcionando, para borrar todo lo que {bot} guarda sobre ti, aquí o en el panel, y borrarlo no levanta el bloqueo.",
		blockedReason: "Motivo",
		blockedNoReason: "No se indicó ningún motivo.",
		blockedSince: "Bloqueado desde",
		blockedUnknown: "Desconocido",
		blockedMistake: "¿Crees que es un error?",
		askOwner: "Ponte en contacto con el dueño del bot.",
		askOne: "Ponte en contacto con {names}, el dueño del bot.",
		askMany: "Ponte en contacto con {names}, los dueños del bot.",
		askOnly:
			"Pedírselo es la única forma de levantar el bloqueo; los moderadores y administradores de un servidor no pueden hacerlo.",
		sentenceGap: " ",
	},
	fr: {
		guildOnly: "Cette commande ne fonctionne que sur un serveur.",
		nsfwOnly: "Cette commande ne fonctionne que dans les salons soumis à une limite d’âge.",
		noLinks: "Les liens ne sont pas autorisés sur ce serveur. Retirez le lien et réessayez.",
		youNeed: "Il vous faut ces permissions : {permissions}",
		iNeed: "Il me faut ces permissions : {permissions}",
		iNeedIn: "Il me faut ces permissions dans {channel} : {permissions}",
		cannotAnswerIn:
			"Je ne l’ai pas exécutée, car je ne pourrais pas vous répondre dans {channel}. Il m’y faut ces permissions : {permissions}",
		pickSubcommand: "Cette commande attend l’une de ces options après son nom : {subcommands}.",
		paused: "{bot} est en pause pour le moment. Le propriétaire du bot peut le relancer depuis le tableau de bord.",
		offHere: "Cette commande est désactivée sur ce serveur. Toute personne ayant Gérer le serveur peut la réactiver.",
		featureOff: "Le propriétaire de {bot} a désactivé cette partie du bot, elle ne fonctionne donc sur aucun serveur.",
		maintenanceTitle: "Cette commande est en maintenance",
		maintenance:
			"Le propriétaire du bot a désactivé `/{name}` pour l’instant. Elle reviendra peut-être, alors réessayez plus tard.",
		cooldown: "Doucement : réessayez dans {time}.",
		ownerOnly: "Cette commande est réservée au propriétaire du bot. La tentative a été enregistrée.",
		notYours: "Seule la personne qui a lancé la commande peut utiliser ces boutons.",
		failureTitle: "Ça n’a pas marché",
		failureDoing: "pendant l’opération",
		failureRunning: "pendant {command}",
		failure:
			"Quelque chose a cassé de notre côté {what}, et vous n’y êtes pour rien. C’est signalé, alors réessayez dans un instant.\n-# Ça continue ? Utilisez `/bug-report` en citant **{reference}**.",
		serviceDown:
			"{service} ne répond pas pour le moment, donc cela n’a pas pu aboutir. Réessayez dans une minute ou deux.",
		databaseDown:
			"Je n’arrive pas à joindre ma base de données pour le moment, donc cela n’a pas pu aboutir. Réessayez dans quelques minutes.",
		storageFull:
			"Cela n’a pas pu être enregistré, car la base de données du bot est pleine. Le propriétaire du bot a été prévenu, alors réessayez plus tard.",
		blockedTitle: "Vous êtes bloqué sur {bot}",
		blocked:
			"Le propriétaire du bot a bloqué votre compte, donc {bot} ne fonctionne plus pour vous, ni sur ce serveur ni ailleurs. Seule `/delete-my-data` fonctionne encore, pour supprimer tout ce que {bot} garde sur vous, ici ou sur le tableau de bord, et la suppression ne lève pas le blocage.",
		blockedReason: "Motif",
		blockedNoReason: "Aucun motif n’a été donné.",
		blockedSince: "Bloqué depuis",
		blockedUnknown: "Inconnu",
		blockedMistake: "Vous pensez que c’est une erreur ?",
		askOwner: "Contactez le propriétaire du bot.",
		askOne: "Contactez {names}, le propriétaire du bot.",
		askMany: "Contactez {names}, les propriétaires du bot.",
		askOnly:
			"Leur demander est le seul moyen de lever le blocage ; les modérateurs et administrateurs d’un serveur ne le peuvent pas.",
		sentenceGap: " ",
	},
	it: {
		guildOnly: "Questo comando funziona solo in un server.",
		nsfwOnly: "Questo comando funziona solo nei canali con limite di età.",
		noLinks: "I link non sono consentiti in questo server. Togli il link e riprova.",
		youNeed: "Ti servono questi permessi: {permissions}",
		iNeed: "Mi servono questi permessi: {permissions}",
		iNeedIn: "Mi servono questi permessi in {channel}: {permissions}",
		cannotAnswerIn:
			"Non l'ho eseguito perché non potrei risponderti in {channel}. Lì mi servono questi permessi: {permissions}",
		pickSubcommand: "Quel comando richiede una di queste opzioni dopo il nome: {subcommands}.",
		paused: "{bot} è in pausa al momento. Il proprietario del bot può riprenderlo dalla dashboard.",
		offHere: "Quel comando è disattivato in questo server. Chiunque abbia Gestisci server può riattivarlo.",
		featureOff: "Il proprietario di {bot} ha disattivato questa parte del bot, quindi non funziona in nessun server.",
		maintenanceTitle: "Questo comando è in manutenzione",
		maintenance:
			"Il proprietario del bot ha disattivato `/{name}` per ora. Potrebbe tornare in futuro, quindi riprova più tardi.",
		cooldown: "Rallenta: riprova tra {time}.",
		ownerOnly: "Questo comando è solo per il proprietario del bot. Il tentativo è stato registrato.",
		notYours: "Solo chi ha eseguito il comando può usare questi pulsanti.",
		failureTitle: "Non ha funzionato",
		failureDoing: "durante l’operazione",
		failureRunning: "durante {command}",
		failure:
			"Qualcosa si è rotto da parte nostra {what}, e non per colpa tua. È stato segnalato, quindi riprova tra un momento.\n-# Succede ancora? Usa `/bug-report` e cita **{reference}**.",
		serviceDown:
			"{service} non risponde al momento, quindi non è stato possibile finire. Riprova tra un paio di minuti.",
		databaseDown:
			"In questo momento non riesco a raggiungere il mio database, quindi non è stato possibile finire. Riprova tra qualche minuto.",
		storageFull:
			"Non è stato possibile salvarlo perché il database del bot è pieno. Il proprietario del bot è stato avvisato, quindi riprova più tardi.",
		blockedTitle: "Sei bloccato su {bot}",
		blocked:
			"Il proprietario del bot ha bloccato il tuo account, quindi {bot} non funziona più per te, né in questo server né altrove. Funziona ancora solo `/delete-my-data`, per eliminare tutto ciò che {bot} conserva su di te, qui o nella dashboard, ed eliminarlo non toglie il blocco.",
		blockedReason: "Motivo",
		blockedNoReason: "Non è stato indicato alcun motivo.",
		blockedSince: "Bloccato dal",
		blockedUnknown: "Sconosciuto",
		blockedMistake: "Pensi che sia un errore?",
		askOwner: "Contatta il proprietario del bot.",
		askOne: "Contatta {names}, il proprietario del bot.",
		askMany: "Contatta {names}, i proprietari del bot.",
		askOnly:
			"Chiederlo a loro è l’unico modo per togliere il blocco; moderatori e amministratori di un server non possono farlo.",
		sentenceGap: " ",
	},
	ru: {
		guildOnly: "Эта команда работает только на сервере.",
		nsfwOnly: "Эта команда работает только в каналах с возрастным ограничением.",
		noLinks: "Ссылки на этом сервере запрещены. Уберите ссылку и попробуйте ещё раз.",
		youNeed: "Вам нужны эти права: {permissions}",
		iNeed: "Мне нужны эти права: {permissions}",
		iNeedIn: "Мне нужны эти права в {channel}: {permissions}",
		cannotAnswerIn:
			"Я не выполнил эту команду, потому что не смог бы ответить вам в {channel}. Там мне нужны эти права: {permissions}",
		pickSubcommand: "После названия этой команды нужно указать одно из: {subcommands}.",
		paused: "{bot} сейчас на паузе. Владелец бота может возобновить его в панели.",
		offHere: "Эта команда выключена на этом сервере. Любой с правом «Управлять сервером» может включить её снова.",
		featureOff: "Владелец {bot} выключил эту часть бота, поэтому она не работает ни на одном сервере.",
		maintenanceTitle: "Эта команда на обслуживании",
		maintenance: "Владелец бота пока выключил `/{name}`. Возможно, она вернётся, так что попробуйте позже.",
		cooldown: "Не так быстро — попробуйте снова через {time}.",
		ownerOnly: "Эта команда только для владельца бота. Попытка записана.",
		notYours: "Эти кнопки может использовать только тот, кто запустил команду.",
		failureTitle: "Не получилось",
		failureDoing: "при этом",
		failureRunning: "при выполнении {command}",
		failure:
			"У нас что-то сломалось {what} — вы здесь ни при чём. Об этом уже сообщено, так что попробуйте ещё раз чуть позже.\n-# Повторяется? Используйте `/bug-report` и укажите **{reference}**.",
		serviceDown: "{service} сейчас не отвечает, поэтому это не удалось завершить. Попробуйте через пару минут.",
		databaseDown:
			"Сейчас у меня нет связи с базой данных, поэтому это не удалось завершить. Попробуйте через несколько минут.",
		storageFull:
			"Не удалось сохранить: база данных бота заполнена. Владелец бота уже знает об этом, так что попробуйте позже.",
		blockedTitle: "Вы заблокированы в {bot}",
		blocked:
			"Владелец бота заблокировал ваш аккаунт, поэтому {bot} больше не работает для вас ни на этом сервере, ни на других. Работает только `/delete-my-data`, чтобы удалить всё, что {bot} хранит о вас, здесь или в панели, и удаление не снимает блокировку.",
		blockedReason: "Причина",
		blockedNoReason: "Причина не указана.",
		blockedSince: "Заблокирован с",
		blockedUnknown: "Неизвестно",
		blockedMistake: "Думаете, это ошибка?",
		askOwner: "Свяжитесь с владельцем бота.",
		askOne: "Свяжитесь с {names}, владельцем бота.",
		askMany: "Свяжитесь с {names}, владельцами бота.",
		askOnly: "Снять блокировку можно только через них; модераторы и администраторы сервера этого не могут.",
		sentenceGap: " ",
	},
	nl: {
		guildOnly: "Deze opdracht werkt alleen in een server.",
		nsfwOnly: "Deze opdracht werkt alleen in kanalen met een leeftijdsgrens.",
		noLinks: "Links zijn niet toegestaan in deze server. Haal de link weg en probeer het opnieuw.",
		youNeed: "Je hebt deze rechten nodig: {permissions}",
		iNeed: "Ik heb deze rechten nodig: {permissions}",
		iNeedIn: "Ik heb deze rechten nodig in {channel}: {permissions}",
		cannotAnswerIn:
			"Ik heb dat niet uitgevoerd, omdat ik je niet kan antwoorden in {channel}. Daar heb ik deze rechten nodig: {permissions}",
		pickSubcommand: "Die opdracht heeft na de naam een van deze nodig: {subcommands}.",
		paused: "{bot} is nu gepauzeerd. De eigenaar van de bot kan hem in het dashboard hervatten.",
		offHere: "Die opdracht staat uit in deze server. Iedereen met Server beheren kan hem weer aanzetten.",
		featureOff: "De eigenaar van {bot} heeft dit deel van de bot uitgezet, dus het werkt in geen enkele server.",
		maintenanceTitle: "Aan deze opdracht wordt gewerkt",
		maintenance:
			"De eigenaar van de bot heeft `/{name}` voorlopig uitgezet. Hij komt misschien terug, dus probeer het later opnieuw.",
		cooldown: "Rustig aan — probeer het over {time} opnieuw.",
		ownerOnly: "Deze opdracht is alleen voor de eigenaar van de bot. De poging is vastgelegd.",
		notYours: "Alleen wie de opdracht heeft uitgevoerd, kan deze knoppen gebruiken.",
		failureTitle: "Dat lukte niet",
		failureDoing: "daarbij",
		failureRunning: "bij {command}",
		failure:
			"Er ging bij ons iets mis {what}, en niet door iets wat jij deed. Het is gemeld, dus probeer het zo opnieuw.\n-# Blijft het gebeuren? Gebruik `/bug-report` en noem **{reference}**.",
		serviceDown:
			"{service} antwoordt nu niet, dus dat kon niet worden afgerond. Probeer het over een paar minuten opnieuw.",
		databaseDown:
			"Ik kan mijn database nu niet bereiken, dus dat kon niet worden afgerond. Probeer het over een paar minuten opnieuw.",
		storageFull:
			"Dat kon niet worden opgeslagen, omdat de database van de bot vol is. De eigenaar van de bot weet ervan, dus probeer het later opnieuw.",
		blockedTitle: "Je bent geblokkeerd voor {bot}",
		blocked:
			"De eigenaar van de bot heeft je account geblokkeerd, dus {bot} werkt niet meer voor je, in deze server en ook nergens anders. Alleen `/delete-my-data` werkt nog, om alles te verwijderen wat {bot} over je bewaart, hier of in het dashboard, en verwijderen heft de blokkade niet op.",
		blockedReason: "Reden",
		blockedNoReason: "Er is geen reden gegeven.",
		blockedSince: "Geblokkeerd sinds",
		blockedUnknown: "Onbekend",
		blockedMistake: "Denk je dat dit een vergissing is?",
		askOwner: "Neem contact op met de eigenaar van de bot.",
		askOne: "Neem contact op met {names}, de eigenaar van de bot.",
		askMany: "Neem contact op met {names}, de eigenaars van de bot.",
		askOnly: "Alleen zij kunnen de blokkade opheffen; moderators en beheerders van een server kunnen dat niet.",
		sentenceGap: " ",
	},
	ja: {
		guildOnly: "このコマンドはサーバー内でのみ使えます。",
		nsfwOnly: "このコマンドは年齢制限のあるチャンネルでのみ使えます。",
		noLinks: "このサーバーではリンクを投稿できません。リンクを取り除いて、もう一度お試しください。",
		youNeed: "次の権限が必要です：{permissions}",
		iNeed: "ボットに次の権限が必要です：{permissions}",
		iNeedIn: "{channel} でボットに次の権限が必要です：{permissions}",
		cannotAnswerIn:
			"{channel} では返信できないため、このコマンドは実行していません。そのチャンネルでボットに次の権限が必要です：{permissions}",
		pickSubcommand: "このコマンドの名前の後に、次のいずれかを付けてください：{subcommands}",
		paused: "{bot} は現在一時停止中です。ボットのオーナーがダッシュボードから再開できます。",
		offHere: "このコマンドはこのサーバーでオフになっています。「サーバー管理」の権限があれば誰でもオンに戻せます。",
		featureOff: "{bot}のオーナーがボットのこの機能をオフにしているため、どのサーバーでも使えません。",
		maintenanceTitle: "このコマンドはメンテナンス中です",
		maintenance:
			"ボットのオーナーが `/{name}` をしばらくオフにしています。今後戻る可能性があるので、後でもう一度お試しください。",
		cooldown: "少し待ってください。{time} 後にもう一度お試しください。",
		ownerOnly: "このコマンドはボットのオーナー専用です。この試みは記録されました。",
		notYours: "これらのボタンは、コマンドを実行した人だけが使えます。",
		failureTitle: "うまくいきませんでした",
		failureDoing: "処理中に",
		failureRunning: "{command} の実行中に",
		failure:
			"{what}こちら側で問題が起きました。あなたの操作が原因ではありません。報告済みなので、少し待ってからもう一度お試しください。\n-# まだ起きる場合は `/bug-report` で **{reference}** を伝えてください。",
		serviceDown: "{service} が現在応答していないため、完了できませんでした。1〜2 分後にもう一度お試しください。",
		databaseDown: "現在データベースに接続できないため、完了できませんでした。数分後にもう一度お試しください。",
		storageFull:
			"ボットのデータベースがいっぱいのため、保存できませんでした。ボットのオーナーには伝わっているので、後でもう一度お試しください。",
		blockedTitle: "{bot} の利用がブロックされています",
		blocked:
			"ボットのオーナーがあなたのアカウントをブロックしたため、このサーバーでも他のサーバーでも {bot} は使えません。使えるのは `/delete-my-data` だけで、ここやダッシュボードで {bot} が保存しているあなたの情報をすべて削除できますが、削除してもブロックは解除されません。",
		blockedReason: "理由",
		blockedNoReason: "理由は示されていません。",
		blockedSince: "ブロック開始",
		blockedUnknown: "不明",
		blockedMistake: "間違いだと思いますか？",
		askOwner: "ボットのオーナーに連絡してください。",
		askOne: "ボットのオーナーである {names} に連絡してください。",
		askMany: "ボットのオーナーである {names} に連絡してください。",
		askOnly: "ブロックを解除してもらう方法はそれだけです。サーバーのモデレーターや管理者は解除できません。",
		sentenceGap: "",
	},
};
