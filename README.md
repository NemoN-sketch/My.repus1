# Інтернет-магазин електроніки — CLI-утиліти

## Предметна область
Набір даних (`data/items.json`) містить інформацію про товари інтернет-магазину електроніки (смартфони, ноутбуки, аудіо, планшети, гаджети): унікальний ідентифікатор, назву, категорію, ціну, кількість на складі та дату надходження.

## Запуск

Запуск автотестів:
```bash
npm test
```

Утиліта калькулятора (Етап 1):
```bash
node src/cli.js sum 1 2 3
```

Утиліта звітів (Етап 2):
```bash
node src/report.js list --category Смартфони --max-price 35000
node src/report.js group --by year
node src/report.js stats --category Ноутбуки
node src/report.js top --n 5 --by quantity
```
