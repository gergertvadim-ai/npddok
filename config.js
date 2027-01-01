// Единый файл настроек «НПД Док».
// Перед публикацией заполните значения ниже — сайт сам подставит их в Оферту,
// Политику, аналитику и партнёрские карточки РКО.
// ВАЖНО: не вписывайте сюда пароли, API-ключи и секретные токены.

window.NPD_DOCS_CONFIG = {
  // 1. Ваш домен (без слеша на конце). Также замените npddok.ru в robots.txt и sitemap.xml.
  siteUrl: 'https://npddok.ru',

  // 2. Реквизиты владельца сервиса для Публичной оферты и Политики (152-ФЗ / 422-ФЗ)
  // Перенесены из соседнего проекта «Повод» (invite-rsvp).
  owner: {
    fullName: 'Гергерт Вадим Андреевич',
    inn: '420551632828',
    email: 'Stimul-0911@yandex.ru'
  },

  // 2б. Каналы приёма заявок на чистый PDF (пока не подключена ЮKassa), как в «Поводе».
  payContacts: {
    email: 'Stimul-0911@yandex.ru',
    vk: 'https://vk.com/id708895869',
    max: 'https://max.ru/u/f9LHodD0cOL-MdEigos0UPUjv89OoLxH_lYWLOTJKKaNnlVQ20DO6NxDIW8',
    tg: 'https://t.me/GergertVadim'
  },

  // 3. Номер счётчика Яндекс Метрики (0 = выключено).
  // Код Метрики загружается только после нажатия «Понятно» в cookie-баннере.
  ymCounterId: 116732274,

  // 4. Партнёрские ссылки РКО и токены маркировки рекламы (ОРД).
  // Пока url пустой — открывается информационное окно-заглушка.
  cpaOffers: {
    'Т-Банк Бизнес': {
      url: '',
      erid: '',
      advertiser: 'АО «ТБанк»'
    },
    'Точка Банк': {
      url: 'https://trk.ppdu.ru/click/xIzdOplj?erid=2SDnjdABGBD',
      erid: '2SDnjdABGBD',
      advertiser: 'ООО «Банк Точка»'
    },
    'Альфа-Банк для бизнеса': {
      url: 'https://trk.ppdu.ru/click/RbEXK3qb?erid=2SDnjeBPX3q',
      erid: '2SDnjeBPX3q',
      advertiser: 'АО «АЛЬФА-БАНК»'
    }
  }
};
