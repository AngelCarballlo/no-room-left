extends "res://scripts/route.gd"

# Nombre, línea, primera parada, cambios, viajeros en el vagón, cola.
const JOBS := [
	["Cambio de andén","ribera",2,1,[-1,-1,3,2,3,4,4,-1,-1,4,4,2],[3,4]],
	["Cruce de viajeros","cumbre",1,1,[-1,-1,3,3,2,-1,1,1,2,3,3,3],[2,3]],
	["Salida en la nieve","cumbre",4,2,[6,5,6,-1,6,5,4,4,6,-1,-1,-1],[5,6]],
	["Dos lados, dos fichas","ribera",3,2,[-1,3,-1,5,3,5,4,5,4,5,5,-1],[4,5]],
	["Última conexión","cumbre",5,2,[7,5,7,6,6,7,5,-1,7,7,-1,-1],[6,7]],
	["Vagón apretado","ribera",5,2,[7,7,6,-1,-1,7,5,7,7,6,7,5],[6,6]],
]
const EXPRESS_LIMITS := [3,3,2,2,2,3]
var job_id := 0
var express := false

func configure(id: int, with_connection:=false) -> bool:
	if id<0 or id>=JOBS.size():
		return false
	job_id=id
	express=with_connection
	restart()
	return true

func job() -> Array:
	return JOBS[job_id]

func first() -> int:
	return int(job()[2])

func final_stop() -> int:
	return first()+1

func queue_at(at: int) -> Array:
	return boarding_party() if at==first() else []

func remaining() -> int:
	return int(job()[3])-moves

func express_limit() -> int:
	return EXPRESS_LIMITS[job_id]

func boarding_party() -> Array:
	var queue: Array=job()[5].duplicate()
	if express:
		queue.append(first()+1)
	return queue

func connecting_passengers() -> int:
	return job()[4].count(first()+1)+boarding_party().count(first()+1)

# Values are in grid steps, not real-time seconds. Empty routes already use red obstruction marks.
func connection_late_cells(at: int, board_after: Array=[], far_only:=false) -> Array[int]:
	var late: Array[int]=[]
	if not express or at!=first()+1:
		return late
	var paths:=preview(at,board_after)
	for i: int in paths:
		var path: Array=paths[i]
		if (not far_only and path.is_empty()) or path.size()>express_limit()+1:
			late.append(i)
	return late

func connection_late_count() -> int:
	return connection_late_cells(first()+1).size()

func connection_ready_count(board_after: Array=[]) -> int:
	return preview(first()+1,board_after).size()-connection_late_cells(first()+1,board_after).size()

func forecast_connection(from: int, to: int) -> int:
	var changed:=_prospective_board(from,to)
	return -1 if changed.is_empty() else connection_ready_count(changed)

func restart() -> void:
	line_id=job()[1]
	stop=first()
	cells=job()[4].duplicate()
	waiting=queue_at(stop)
	delivered=0
	moves=0
	skipped=0
	score=0
	finished=false

func phase() -> String:
	if finished:
		return "done"
	if cells.has(stop):
		return "unload"
	if not waiting.is_empty():
		return "load"
	return "advance"

func board(target: int, queue_index: int=0) -> bool:
	return phase()=="load" and super.board(target,queue_index)

func move(from: int, to: int) -> bool:
	return remaining()>0 and super.move(from,to)

func depart() -> bool:
	match phase():
		"unload":
			var leaving:=exits()
			if leaving.size()!=cells.count(stop) or (express and stop==final_stop() and connection_late_count()>0):
				return false
			for rider: Array in leaving:
				cells[rider[0]]=EMPTY
			delivered+=leaving.size()
			score=100*delivered
			if stop==final_stop():
				finished=true
			return true
		"advance":
			if stop==final_stop():
				finished=true
			else:
				stop+=1
				waiting=queue_at(stop)
			return true
	return false

func total_passengers() -> int:
	var initial: Array=job()[4]
	return initial.count(first())+connecting_passengers()

func _prospective_board(from: int, to: int) -> Array:
	if finished or remaining()<=0 or not _valid_cell(from) or not _valid_cell(to) or cells[from]==EMPTY or cells[to]!=EMPTY:
		return []
	var board_after:=cells.duplicate()
	board_after[to]=board_after[from]
	board_after[from]=EMPTY
	return board_after

func forecast(from: int, to: int) -> Vector2i:
	var changed:=_prospective_board(from,to)
	if changed.is_empty():
		return Vector2i(-1,-1)
	return Vector2i(blocked_on(stop,changed),blocked_on(stop+1,changed) if stop<final_stop() else -1)

func blocked_on(at: int, board_after: Array=[]) -> int:
	var count:=0
	var paths:=preview(at,board_after)
	for i: int in paths:
		if paths[i].is_empty():
			count+=1
	return count

func snapshot() -> Dictionary:
	var state:=super.snapshot()
	state["job"]=job_id
	state["express"]=express
	return state

func restore(data: Dictionary) -> bool:
	# Active jobs aren't written to disk; this validates local undo snapshots.
	if data.get("job")!=job_id or data.get("express",false)!=express or data.get("line")!=line_id or not _integer(data.get("stop"),first(),final_stop()):
		return false
	var queue: Variant=data.get("waiting")
	if not queue is Array or not _integer(data.get("moves"),0,job()[3]):
		return false
	var authored:=queue_at(int(data["stop"]))
	var normalized: Array[int]=[]
	for rider: Variant in queue:
		if not _integer(rider,int(data["stop"])+1,STOPS.size()-1) or not authored.has(int(rider)):
			return false
		authored.erase(int(rider))
		normalized.append(int(rider))
	var regular:=data.duplicate()
	regular["waiting"]=[]
	var done: Variant=regular.get("finished")
	if not done is bool or (done and (int(data["stop"])!=final_stop() or not queue.is_empty() or not data.get("cells") is Array or data["cells"].has(final_stop()))):
		return false
	regular["finished"]=false
	if not super.restore(regular):
		return false
	waiting.assign(normalized)
	finished=done
	return true
