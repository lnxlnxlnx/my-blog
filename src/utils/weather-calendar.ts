import { parseWeatherForecast, type WeatherHour } from "./weather-forecast";

type ChartInstance = { destroy: () => void };
type ChartConstructor = new (
	canvas: HTMLCanvasElement,
	config: Record<string, unknown>,
) => ChartInstance;

declare global {
	interface Window {
		Chart?: ChartConstructor;
	}
}

let chartScriptPromise: Promise<ChartConstructor> | undefined;

function loadChartJs(): Promise<ChartConstructor> {
	if (window.Chart) return Promise.resolve(window.Chart);
	chartScriptPromise ??= new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src =
			"https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js";
		script.onload = () =>
			window.Chart
				? resolve(window.Chart)
				: reject(new Error("图表脚本未加载"));
		script.onerror = () => reject(new Error("图表脚本加载失败"));
		document.head.append(script);
	});
	return chartScriptPromise;
}

function getPosition(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) {
			reject(new Error("浏览器不支持定位"));
			return;
		}
		navigator.geolocation.getCurrentPosition(resolve, reject, {
			enableHighAccuracy: false,
			timeout: 10000,
			maximumAge: 30 * 60 * 1000,
		});
	});
}

function requiredElement<T extends Element>(
	root: Element,
	selector: string,
): T {
	const element = root.querySelector<T>(selector);
	if (!element) throw new Error(`天气组件缺少 ${selector}`);
	return element;
}

/** Owns the weather request and chart across sidebar reconnects during Swup navigation. */
class WeatherCalendar extends HTMLElement {
	private chart: ChartInstance | undefined;
	private request: AbortController | undefined;
	private refreshTimer: number | undefined;
	private generation = 0;

	connectedCallback(): void {
		void this.load();
	}

	disconnectedCallback(): void {
		this.generation += 1;
		this.request?.abort();
		window.clearTimeout(this.refreshTimer);
		this.chart?.destroy();
		this.chart = undefined;
	}

	private async load(): Promise<void> {
		const generation = ++this.generation;
		this.request?.abort();
		window.clearTimeout(this.refreshTimer);
		const status = requiredElement<HTMLElement>(this, "[data-weather-status]");
		status.textContent = "正在获取位置…";

		try {
			const position = await getPosition();
			if (!this.isConnected || generation !== this.generation) return;
			status.textContent = "正在获取天气…";
			const url = new URL("https://api.open-meteo.com/v1/forecast");
			url.search = new URLSearchParams({
				latitude: position.coords.latitude.toFixed(2),
				longitude: position.coords.longitude.toFixed(2),
				hourly: "temperature_2m,weather_code",
				past_hours: "24",
				forecast_hours: "24",
				timezone: "auto",
			}).toString();
			this.request = new AbortController();
			const response = await fetch(url, { signal: this.request.signal });
			if (!response.ok) throw new Error(`天气请求失败 (${response.status})`);
			const hours = parseWeatherForecast(await response.json());
			if (!this.isConnected || generation !== this.generation) return;
			this.renderWeather(hours);
			this.refreshTimer = window.setTimeout(
				() => void this.load(),
				3_600_000 - (Date.now() % 3_600_000) + 15_000,
			);
			await this.renderChart(hours, generation);
		} catch (error) {
			if (!this.isConnected || generation !== this.generation) return;
			const locationDenied =
				typeof error === "object" &&
				error !== null &&
				"code" in error &&
				error.code === 1;
			const locationTimedOut =
				typeof error === "object" &&
				error !== null &&
				"code" in error &&
				error.code === 3;
			status.textContent = locationDenied
				? "未获得定位权限，无法显示当地天气"
				: locationTimedOut
					? "定位超时，无法显示当地天气"
					: error instanceof Error
						? error.message
						: "天气加载失败";
		}
	}

	private renderWeather(hours: WeatherHour[]): void {
		const current = hours[24];
		requiredElement<HTMLElement>(this, "[data-weather-now]").textContent =
			`${Math.round(current.temperature)}°C`;
		requiredElement<HTMLElement>(this, "[data-weather-condition]").textContent =
			`${current.symbol} ${current.condition}`;
		requiredElement<HTMLElement>(this, "[data-weather-status]").textContent =
			"过去 24 小时 · 未来 24 小时";

		const strip = requiredElement<HTMLElement>(this, "[data-weather-hours]");
		const table = requiredElement<HTMLTableSectionElement>(
			this,
			"[data-weather-table]",
		);
		const stripItems = document.createDocumentFragment();
		const rows = document.createDocumentFragment();
		hours.forEach((hour, index) => {
			const item = document.createElement("div");
			item.className = `flex w-14 shrink-0 flex-col items-center rounded px-1 py-1 text-[11px] ${index === 24 ? "bg-(--btn-plain-bg-hover) text-(--primary)" : "text-neutral-600 dark:text-neutral-300"}`;
			item.title = `${hour.time.slice(5, 10)} ${hour.time.slice(11)} ${hour.condition} ${hour.temperature}°C`;
			item.setAttribute("aria-label", item.title);
			for (const text of [
				hour.time.slice(11),
				hour.symbol,
				`${Math.round(hour.temperature)}°`,
			]) {
				const part = document.createElement("span");
				part.textContent = text;
				item.append(part);
			}
			stripItems.append(item);

			const row = document.createElement("tr");
			for (const text of [hour.time, hour.condition, `${hour.temperature}°C`]) {
				const cell = document.createElement("td");
				cell.textContent = text;
				row.append(cell);
			}
			rows.append(row);
		});
		strip.replaceChildren(stripItems);
		table.replaceChildren(rows);
		const scroll = requiredElement<HTMLElement>(this, "[data-weather-scroll]");
		scroll.hidden = false;
		const slider = requiredElement<HTMLInputElement>(
			this,
			"[data-weather-slider]",
		);
		slider.hidden = false;
		slider.oninput = () => {
			scroll.scrollLeft =
				(Number(slider.value) / 100) *
				(scroll.scrollWidth - scroll.clientWidth);
		};
		const syncSlider = () => {
			slider.value = String(
				Math.round(
					(100 * scroll.scrollLeft) / (scroll.scrollWidth - scroll.clientWidth),
				),
			);
		};
		scroll.onscroll = syncSlider;
		const currentItem = strip.children[24] as HTMLElement;
		scroll.scrollLeft =
			currentItem.offsetLeft - strip.offsetLeft - scroll.clientWidth / 2;
		syncSlider();
		requiredElement<HTMLElement>(this, "[data-weather-chart-section]").hidden =
			false;
	}

	private async renderChart(
		hours: WeatherHour[],
		generation: number,
	): Promise<void> {
		const chartError = requiredElement<HTMLElement>(
			this,
			"[data-weather-chart-error]",
		);
		chartError.hidden = true;
		try {
			const Chart = await loadChartJs();
			if (!this.isConnected || generation !== this.generation) return;
			const canvas = requiredElement<HTMLCanvasElement>(
				this,
				"[data-weather-chart]",
			);
			const context = canvas.getContext("2d");
			if (!context) throw new Error("浏览器不支持图表绘制");
			const fill = context.createLinearGradient(0, 0, 0, 128);
			fill.addColorStop(0, "rgba(129, 140, 248, 0.3)");
			fill.addColorStop(1, "rgba(129, 140, 248, 0)");
			this.chart?.destroy();
			this.chart = new Chart(canvas, {
				type: "line",
				data: {
					labels: hours.map(
						(hour) => `${hour.time.slice(5, 10)} ${hour.time.slice(11)}`,
					),
					datasets: [
						{
							data: hours.map((hour) => hour.temperature),
							borderColor: "#818cf8",
							backgroundColor: fill,
							borderWidth: 2,
							pointRadius: 0,
							pointHoverRadius: 4,
							tension: 0.35,
							fill: true,
						},
					],
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					interaction: { mode: "index", intersect: false },
					plugins: {
						legend: { display: false },
						tooltip: {
							callbacks: {
								label: (item: { formattedValue: string }) =>
									`${item.formattedValue}°C`,
							},
						},
					},
					scales: {
						x: {
							grid: { display: false },
							ticks: { color: "#9ca3af", maxTicksLimit: 5, maxRotation: 0 },
						},
						y: {
							grid: { color: "rgba(156, 163, 175, 0.15)" },
							ticks: {
								color: "#9ca3af",
								maxTicksLimit: 4,
								callback: (value: number) => `${value}°`,
							},
						},
					},
				},
			});
		} catch (error) {
			chartError.textContent =
				error instanceof Error ? error.message : "图表加载失败";
			chartError.hidden = false;
		}
	}
}

if (!customElements.get("weather-calendar")) {
	customElements.define("weather-calendar", WeatherCalendar);
}
