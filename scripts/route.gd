extends RefCounted

const STOPS := ["Cocheras", "Paseo del Sol", "Mercado", "Cruce", "Ribera", "Estación Nevada", "Pinar", "Terminal"]
const SCHEDULE := [[2, 4, 5], [2, 3], [4, 7], [5, 6], [7, 6], [6, 7], [7, 7], []]
const ROUTE_ORDER := ["paseo", "ribera", "cumbre"]
const LINES := {
	"paseo": {"name":"Paseo del Sol","color":"#b95d43","badge":"1","par":3,
		"stops":STOPS,"short":["Base","Paseo","Mercado","Cruce","Ribera","Nevada","Pinar","Terminal"],
		"schedule":SCHEDULE,"sides":[0,0,0,0,0,0,0,0],
		"tag":"Dos puertas en todas las paradas"},
	"ribera": {"name":"Trasbordo de Ribera","color":"#557d64","badge":"2","par":4,
		"stops":["Cocheras","Paseo del Sol","Mercado","Muelle","Ribera","Estación Nevada","Pinar","Terminal"],
		"short":["Base","Paseo","Mercado","Muelle","Ribera","Nevada","Pinar","Terminal"],
		"schedule":[[2,3,7],[2,4,5],[3,4,6],[4,6],[5,7],[6,7],[7,7],[]],
		"sides":[0,0,1,-1,1,0,-1,0],
		"tag":"Los andenes cambian de lado"},
	"cumbre": {"name":"Expreso a Cumbre","color":"#5c7199","badge":"3","par":3,
		"stops":["Cocheras","Paseo del Sol","Mercado","Viaducto","Bosque","Estación Nevada","Refugio","Cumbre"],
		"short":["Base","Paseo","Mercado","Viaducto","Bosque","Nevada","Refugio","Cumbre"],
		"schedule":[[5,7,6],[3,7,5],[4,6,7],[5,7],[5],[6,7],[7,7],[]],
		"sides":[0,1,-1,0,1,-1,1,0],
		"tag":"Viajes largos y un vagón que se llena"}
}
const EMPTY := -1
const DOORS := [3, 5, 6, 8]

var line_id := "paseo"
var cells: Array = []
var waiting: Array = []
var stop := 0
var delivered := 0
var moves := 0
var skipped := 0
var score := 0
var finished := false

func spec() -> Dictionary:
	return LINES[line_id]

func start_route(id: String) -> bool:
	if not LINES.has(id):
		return false
	line_id=id
	restart()
	return true

func restart() -> void:
	cells.resize(12)
	cells.fill(EMPTY)
	stop = 0
	waiting = spec()["schedule"][0].duplicate()
	delivered = 0
	moves = 0
	skipped = 0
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
	moves += 1
	return true

func allowed_doors(at: int = -1) -> Array:
	var index := stop if at<0 else at
	var side: int = spec()["sides"][index]
	return [5,8] if side==1 else ([3,6] if side==-1 else DOORS.duplicate())

# Boarding keeps its existing legal rules; only the visual entry uses the closest open door.
func boarding_door(target: int) -> int:
	if not _valid_cell(target):
		return -1
	var closest: int=-1
	var best:=100
	for door: int in allowed_doors():
		var distance:=absi(target%3-door%3)+absi(floori(target/3.0)-floori(door/3.0))
		if distance<best:
			closest=door
			best=distance
	return closest

func preview(at: int, board_after: Array=[]) -> Dictionary:
	var result := {}
	if at<stop or at>=STOPS.size():
		return result
	var open := allowed_doors(at)
	var board_view:=cells if board_after.is_empty() else board_after
	for i in range(board_view.size()):
		if board_view[i]!=at:
			continue
		var queue := [i]
		var parent := {i: -1}
		result[i]=[]
		while not queue.is_empty():
			var here: int = queue.pop_front()
			if open.has(here):
				var steps := [here]
				while parent[here]!=-1:
					here=parent[here]
					steps.push_front(here)
				result[i]=steps
				break
			var x := here%3
			var neighbors := [here-3,here+3]
			if x>0: neighbors.append(here-1)
			if x<2: neighbors.append(here+1)
			for next: int in neighbors:
				# At later stops assume earlier destinations got off; later ones must move.
				if _valid_cell(next) and not parent.has(next) and board_view[next]<=at:
					parent[next]=here
					queue.append(next)
	return result

func blocking_cells(at: int) -> Array:
	var paths := preview(at)
	var result := []
	for origin: int in paths:
		if not paths[origin].is_empty(): continue
		var queue := [origin]
		var seen := {origin:true}
		while not queue.is_empty():
			var here: int=queue.pop_front()
			var candidates := [here-3,here+3]
			if here%3>0: candidates.append(here-1)
			if here%3<2: candidates.append(here+1)
			for next: int in candidates:
				if not _valid_cell(next) or seen.has(next): continue
				seen[next]=true
				if cells[next]>at:
					if not result.has(next): result.append(next)
				else:
					queue.append(next)
	return result

func exits() -> Array:
	var result := []
	var paths := preview(stop)
	for index: int in paths:
		if not paths[index].is_empty():
			result.append([index,paths[index].back()])
	return result

func blocked() -> int:
	return cells.count(stop)-exits().size()

func total_passengers() -> int:
	var total := 0
	for group: Array in spec()["schedule"]:
		total+=group.size()
	return total

func medal() -> int:
	if not finished: return 0
	if delivered==total_passengers(): return 3 if moves<=int(spec()["par"]) else 2
	return 1 if delivered*4>=total_passengers()*3 else 0

func depart() -> bool:
	if finished:
		return false
	var leaving := exits()
	if leaving.size()!=cells.count(stop):
		return false
	for e: Array in leaving:
		cells[e[0]]=EMPTY
	delivered+=leaving.size()
	score+=100*leaving.size()
	skipped+=waiting.size()
	if stop==STOPS.size()-1:
		finished=true
	else:
		stop+=1
		waiting=spec()["schedule"][stop].duplicate()
	return true

func snapshot() -> Dictionary:
	return {"v":2,"line":line_id,"stop":stop,"cells":cells.duplicate(),"waiting":waiting.duplicate(),"score":score,"delivered":delivered,"finished":finished,"moves":moves,"skipped":skipped}

func restore(data: Dictionary) -> bool:
	if not _integer(data.get("v"),1,2) or not _integer(data.get("stop"),0,7):
		return false
	var legacy: bool = int(data["v"])==1
	var id: Variant = "paseo" if legacy else data.get("line")
	if not id is String or not LINES.has(id):
		return false
	var at := int(data["stop"])
	var board_data: Variant = data.get("cells")
	var wait_data: Variant = data.get("waiting")
	if not board_data is Array or board_data.size()!=12 or not wait_data is Array or wait_data.size()>3:
		return false
	for value: Variant in board_data:
		if not _integer(value,-1,7) or (int(value)>=0 and int(value)<at):
			return false
	var authored_waiting: Array = LINES[id]["schedule"][at].duplicate()
	for value: Variant in wait_data:
		if not _integer(value,at+1,7) or not authored_waiting.has(int(value)):
			return false
		authored_waiting.erase(int(value))
	if not _integer(data.get("score"),0,100000) or not _integer(data.get("delivered"),0,24) or not data.get("finished") is bool:
		return false
	var used_moves: Variant = 0 if legacy else data.get("moves")
	var left: Variant = 0 if legacy else data.get("skipped")
	if not _integer(used_moves,0,1000000) or not _integer(left,0,24):
		return false
	if int(data["score"])!=100*int(data["delivered"]) or (data["finished"] and (at!=7 or board_data.count(-1)!=12)):
		return false
	line_id=id
	stop=at
	cells=[]
	waiting=[]
	for value: Variant in board_data: cells.append(int(value))
	for value: Variant in wait_data: waiting.append(int(value))
	score=int(data["score"])
	delivered=int(data["delivered"])
	finished=data["finished"]
	moves=int(used_moves)
	skipped=int(left)
	return true

static func _integer(value: Variant, lower: int, upper: int) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value)==floorf(float(value)) and float(value)>=float(lower) and float(value)<=float(upper)

func _valid_cell(i: int) -> bool:
	return i>=0 and i<cells.size()
