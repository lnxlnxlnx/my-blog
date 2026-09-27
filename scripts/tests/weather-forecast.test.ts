import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWeatherForecast } from "../../src/utils/weather-forecast";

test("parses exactly 24 past and 24 current/future hourly conditions", () => {
	const times = Array.from({ length: 48 }, (_, index) =>
		new Date(Date.UTC(2026, 8, 26, 9 + index)).toISOString().slice(0, 16),
	);
	const forecast = parseWeatherForecast({
		hourly: {
			time: times,
			temperature_2m: times.map((_, index) => index),
			weather_code: times.map(() => 0),
		},
	});

	assert.equal(forecast.length, 48);
	assert.equal(forecast[0].temperature, 0);
	assert.equal(forecast[24].temperature, 24);
	assert.equal(forecast[47].temperature, 47);
	assert.equal(forecast[24].condition, "晴");
});

test("rejects incomplete or invalid hourly weather data", () => {
	assert.throws(
		() =>
			parseWeatherForecast({
				hourly: {
					time: Array(48).fill("2026-09-27T09:00"),
					temperature_2m: Array(47).fill(20),
					weather_code: Array(48).fill(0),
				},
			}),
		/Error|天气数据不完整/,
	);
	assert.throws(
		() =>
			parseWeatherForecast({
				hourly: {
					time: Array(48).fill("2026-09-27T09:00"),
					temperature_2m: Array(48).fill(null),
					weather_code: Array(48).fill(0),
				},
			}),
		/Error|天气数据不完整/,
	);
});
