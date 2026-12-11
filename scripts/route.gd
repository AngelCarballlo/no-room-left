extends RefCounted

const STOPS := ["Cocheras", "Paseo del Sol", "Mercado", "Cruce", "Ribera", "Estación Nevada", "Pinar", "Terminal"]
const SCHEDULE := [[2, 4, 5], [2, 3], [4, 7], [5, 6], [7, 6], [6, 7], [7, 7], []]
const EMPTY := -1
const DOORS := [3, 5, 6, 8]

var cells: Array = []
var waiting: Array = []
var stop := 0
var delivered := 0
var score := 0
var finished := false

func restart() -> void:
	cells.resize(12)
	cells.fill(EMPTY)
	stop = 0
	waiting = SCHEDULE[0].duplicate()
	delivered = 0
	score = 0
	finished = false

func board(target: int, queue_index: int = 0) -> bool:
	if finished or not _valid_cell(target) or cells[target] != EMPTY or queue_index < 0 or queue_index >= waiting.size():
		return false
	cells[target] = waiting.pop_at(queue_index)
	return true

func move(from: int, to: int) -> bool:
	if finished or not _valid_cell(from) or not _valid_cell(to) or cells[from] == EMPTY or cells[to] != EMPTY:
		return false
	cells[to] = cells[from]
	cells[from] = EMPTY
	return true

func exits() -> Array:
	var result := []
	# Other due passengers can also move out of the way; later riders cannot.
	for i in range(cells.size()):
		if cells[i] != stop:
			continue
		var queue := [i]
		var seen := {i: true}
		while not queue.is_empty():
			var here: int = queue.pop_front()
			if DOORS.has(here):
				result.append([i, here])
				break
			var x := here % 3
			var neighbors := [here - 3, here + 3]
			if x > 0:
				neighbors.append(here - 1)
			if x < 2:
				neighbors.append(here + 1)
			for next: int in neighbors:
				if _valid_cell(next) and not seen.has(next) and (cells[next] == EMPTY or cells[next] == stop):
					seen[next] = true
					queue.append(next)
	return result

func blocked() -> int:
	return cells.count(stop) - exits().size()

func depart() -> bool:
	if finished:
		return false
	var leaving := exits()
	if leaving.size() != cells.count(stop):
		return false
	for e: Array in leaving:
		cells[e[0]] = EMPTY
	delivered += leaving.size()
	score += 100 * leaving.size()
	if stop == STOPS.size() - 1:
		finished = true
	else:
		stop += 1
		waiting = SCHEDULE[stop].duplicate()
	return true

func snapshot() -> Dictionary:
	return {"v": 1, "stop": stop, "cells": cells.duplicate(), "waiting": waiting.duplicate(), "score": score, "delivered": delivered, "finished": finished}

func restore(data: Dictionary) -> bool:
	if not _integer(data.get("v"), 1, 1) or not _integer(data.get("stop"), 0, 7):
		return false
	var at := int(data["stop"])
	var board_data: Variant = data.get("cells")
	var wait_data: Variant = data.get("waiting")
	if not board_data is Array or board_data.size() != 12 or not wait_data is Array or wait_data.size() > 3:
		return false
	for value: Variant in board_data:
		if not _integer(value, -1, 7) or (int(value) >= 0 and int(value) < at):
			return false
	var authored_waiting: Array = SCHEDULE[at].duplicate()
	for value: Variant in wait_data:
		if not _integer(value, at + 1, 7) or not authored_waiting.has(int(value)):
			return false
		authored_waiting.erase(int(value))
	if not _integer(data.get("score"), 0, 100000) or not _integer(data.get("delivered"), 0, 20) or not data.get("finished") is bool:
		return false
	if int(data["score"]) != 100 * int(data["delivered"]) or (data["finished"] and (at != 7 or board_data.count(-1) != 12)):
		return false
	stop = at
	cells = []
	waiting = []
	for value: Variant in board_data:
		cells.append(int(value))
	for value: Variant in wait_data:
		waiting.append(int(value))
	score = int(data["score"])
	delivered = int(data["delivered"])
	finished = data["finished"]
	return true

static func _integer(value: Variant, lower: int, upper: int) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value) == floorf(float(value)) and float(value) >= lower and float(value) <= upper

func _valid_cell(i: int) -> bool:
	return i >= 0 and i < cells.size()
