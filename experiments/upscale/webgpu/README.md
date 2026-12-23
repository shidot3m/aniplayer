# Апскейл: WGSL-пассы и паритет Q0

Браузерный паритет NN-апскейла: приложение исполняет собственные WGSL compute-пассы
(`src/features/player/renderer/nn/`), а ONNX Runtime - численный оракул. ONNX-артефакты
снимаются со стенда `../models` (см. `../models/README.md`); здесь их граф компилируется в
слои, которые понимает раннер.

## Что здесь

- `compile_models.py` читает `.cache/upscale-models/artifacts/*.onnx`, раскладывает каждый
  граф в слои (`conv`, `silu`, `add`, `repeatChannels`, `depthToSpace`, `clip`), складывает
  веса в один `weights.bin` и сохраняет детерминированный кадр и выход ONNX-оракула в
  `generated/<модель>/`. Перед записью сверяет собранные слои с оракулом.
- `parity.ts` / `parity.html` гоняют каждую модель через `NnRunner` на реальном
  GPU-устройстве (без запрошенных фич, то есть без `shader-f16`) и хешируют кадр Anime4K A+A
  для golden-сравнения.
- `run_parity.py` поднимает Vite, открывает страницу в Chrome через Playwright и печатает
  метрики; падает при выходе за допуск, недетерминизме или смене golden-хеша.
- `anime4k-aa.golden.json` - хеши кадра Anime4K A+A (выход шейдеров и полный путь
  отображения через `Anime4kRenderer`), снятые до работ по NN-пассам. Обе стороны сравнения -
  одна машина и драйвер: golden ловит регрессию пути Anime4K, а не кроссплатформенную
  идентичность.

## Запуск

```
python ../models/export_models.py      # если артефактов ещё нет
python run_parity.py                   # компилирует модели, гоняет паритет и golden
python run_parity.py --record-golden    # переписать golden (осознанно, объяснить в PR)
```

`generated/` не коммитится. Нужны Chrome с WebGPU и Python-пакет `playwright`.
