"""8교시 전처리 결과 시각화 모듈."""

from common.plotting import plt, save_figure


def draw_comparison(ctx, result, out):
    # 실제 실행 결과에서 행/열을 읽습니다. 150, 9를 고정하지 않습니다.
    fig, axes = plt.subplots(1, 2, figsize=(8.8, 3.3))
    for ax, values, title in [
        (axes[0], [result["input_rows"], result["processed_rows"]], "Row count"),
        (axes[1], [result["input_columns"], result["processed_columns"]], "Column count"),
    ]:
        bars = ax.bar(["Raw", "Processed"], values)
        ax.bar_label(bars, padding=3)
        ax.set(title=title, ylim=(0, max(max(values) * 1.2, 1)))
        ax.grid(axis="y", alpha=0.25)
    save_figure(fig, out / "figures/preprocessing_comparison.png")