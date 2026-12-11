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
var job_id := 0

func configure(id: int) -> bool:
	if id<0 or id>=JOBS.size():
		return false
	job_id=id
	restart()
	return true

func job() -> Array:
	return JOBS[job_id]

func first() -> int:
	return int(job()[2])

func remaining() -> int:
	return int(job()[3])-moves

func restart() -> void:
	line_id=job()[1]
	stop=first()
	cells=job()[4].duplicate()
	waiting=job()[5].duplicate()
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
			if leaving.size()!=cells.count(stop):
				return false
			for rider: Array in leaving:
				cells[rider[0]]=EMPTY
			delivered+=leaving.size()
			score=100*delivered
			if stop>first():
				finished=true
			return true
		"advance":
			if stop>first():
				finished=true
			else:
				stop+=1
			return true
	return false

func total_passengers() -> int:
	var initial: Array=job()[4]
	var queue: Array=job()[5]
	return initial.count(first())+initial.count(first()+1)+queue.count(first()+1)

func forecast(from: int, to: int) -> Vector2i:
	if finished or remaining()<=0 or not _valid_cell(from) or not _valid_cell(to) or cells[from]==EMPTY or cells[to]!=EMPTY:
		return Vector2i(-1,-1)
	var board_after:=cells.duplicate()
	board_after[to]=board_after[from]
	board_after[from]=EMPTY
	return Vector2i(blocked_on(stop,board_after),blocked_on(stop+1,board_after) if stop==first() else -1)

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
	return state

func restore(data: Dictionary) -> bool:
	# Active jobs aren't written to disk; this validates local undo snapshots.
	if data.get("job")!=job_id or data.get("line")!=line_id or not _integer(data.get("stop"),first(),first()+1):
		return false
	var queue: Variant=data.get("waiting")
	if not queue is Array or not _integer(data.get("moves"),0,job()[3]):
		return false
	var authored: Array=job()[5].duplicate() if int(data["stop"])==first() else []
	for rider: Variant in queue:
		if not authored.has(rider):
			return false
		authored.erase(rider)
	var regular:=data.duplicate()
	regular["waiting"]=[]
	if not super.restore(regular):
		return false
	waiting.assign(queue)
	return true
