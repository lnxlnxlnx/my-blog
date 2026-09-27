export interface WeatherHour {
	time: string;
	temperature: number;
	condition: string;
	symbol: string;
}

function weatherCondition(
	code: number,
): Pick<WeatherHour, "condition" | "symbol"> {
	if (code === 0) return { condition: "晴", symbol: "☀" };
	if (code <= 3) return { condition: "多云", symbol: "☁" };
	if (code <= 48) return { condition: "雾", symbol: "≋" };
	if (code <= 67 || (code >= 80 && code <= 82)) {
		return { condition: "雨", symbol: "☂" };
	}
	if (code <= 86) return { condition: "雪", symbol: "❄" };
	return { condition: "雷雨", symbol: "ϟ" };
}

/** Validate the 48 hourly records before either weather view uses them. */
export function parseWeatherForecast(value: unknown): WeatherHour[] {
	const hourly = (value as { hourly?: Record<string, unknown> } | null)?.hourly;
	const times = hourly?.time;
	const temperatures = hourly?.temperature_2m;
	const codes = hourly?.weather_code;
	if (
		!Array.isArray(times) ||
		!Array.isArray(temperatures) ||
		!Array.isArray(codes) ||
		times.length !== 48 ||
		temperatures.length !== 48 ||
		codes.length !== 48
	) {
		throw new Error("天气数据不完整");
	}

	return times.map((time, index) => {
		const temperature = temperatures[index];
		const code = codes[index];
		if (
			typeof time !== "string" ||
			!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) ||
			typeof temperature !== "number" ||
			!Number.isFinite(temperature) ||
			typeof code !== "number" ||
			!Number.isFinite(code)
		) {
			throw new Error("天气数据不完整");
		}
		return { time, temperature, ...weatherCondition(code) };
	});
}
