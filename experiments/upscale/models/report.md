# Апскейл: экспорт моделей и паритет

Сгенерировано `experiments/upscale/models/export_models.py` из `manifest.json`;
вручную не редактируется.

Вход паритета: `1x3x90x160`, seed `121` — один детерминированный кадр
(градиент, шахматка границ и шум по каналам). Метрика: `|PyTorch - ONNX|` по всем
элементам выхода в FP32; `p99` — 99-й перцентиль ошибки.
Допуск: max-abs ≤ `1.00e-04`, p99 ≤ `1.00e-05`.

## Источники

| Источник | Репозиторий | Ревизия | Лицензия |
| --- | --- | --- | --- |
| eranet | https://github.com/NevermindNilas/eranet | `5da1382445ee9c103839a1a127411cf85b823abe` | MIT |
| artcnn | https://github.com/Artoriuz/ArtCNN | `0837e5326e710f49e2ab0a8d995da0708047442e` | MIT |

## Модели и паритет

| Модель | Архитектура | Параметры | ONNX, байт | Conv | max-abs | p99 | Допуск |
| --- | --- | --- | --- | --- | --- | --- | --- |
| eranet-n12 | eranet | 115,340 | 558,057 | 14 | 1.19e-06 | 5.07e-07 | да |
| eranet-n16 | eranet | 152,332 | 735,187 | 18 | 2.00e-06 | 1.01e-06 | да |
| artcnn-chroma | artcnn-chroma | 926,146 | 3,800,550 | 27 | 3.48e-06 | 1.95e-06 | да |

## Fusion N12/N16 в FP32

Многобрабочный блок ERANet свёрнут в одну 3x3 до конвертации; ошибка —
относительное расхождение выхода до и после свёртки на FP32-входе.

| Модель | Относительная ошибка |
| --- | --- |
| eranet-n12 | 9.83e-07 |
| eranet-n16 | 1.79e-06 |

## Артефакты

Бинарники не коммитятся: они лежат в `.cache/upscale-models/artifacts/` и
воспроизводятся скриптом.

| Модель | Файл | sha256 |
| --- | --- | --- |
| eranet-n12 | artifacts/eranet-n12.onnx | `37d6042efb99f9fd19358ec0b48cc9f7c11ab6dfa3a004e844e05e87c8662d03` |
| eranet-n16 | artifacts/eranet-n16.onnx | `55382058aec7b038d9393e3e37147a70989f216bd99fe9c890e5ca370799fd48` |
| artcnn-chroma | artifacts/artcnn-chroma.onnx | `7e0d8a1950844b4fc3091e7e2feb3ccc44bf807ab767a6fc3690e55b9edca657` |
