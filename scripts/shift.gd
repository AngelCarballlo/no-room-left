extends "res://scripts/dispatch.gd"

# Nombre, línea, primera parada, cambios, viajeros en el vagón, cola por parada.
# Los índices de los destinos son los de la línea; un tren puede seguir tras el relevo.
const SERVICES := [
	["Primer relevo","ribera",2,1,[-1,4,3,-1,-1,2,-1,-1,5,-1,4,5],[[3,4],[4,4],[]]],
	["Andén contrario","ribera",3,1,[5,-1,3,4,-1,4,4,3,-1,6,-1,4],[[4,5],[6,6],[]]],
	["El túnel","cumbre",1,2,[-1,-1,1,4,1,-1,5,4,3,-1,2,2],[[3,5],[5,5],[5],[]]],
	["Último ascenso","cumbre",4,2,[5,5,-1,5,7,7,-1,6,4,4,5,7],[[7,6],[7,7],[7],[]]],
	["Aforo completo","ribera",2,3,[4,5,3,3,2,6,3,2,3,-1,4,6],[[4,4,3],[5,5],[5],[]],{3:5}],
]

func configure(id: int, with_connection := false) -> bool:
	if id<0 or id>=SERVICES.size() or with_connection:
		return false
	job_id=id
	express=false
	restart()
	return true

func job() -> Array:
	return SERVICES[job_id]

func revision() -> String:
	# Titles can change without invalidating a local mid-shift position.
	var rules:=job().slice(1)
	rules.append(spec()["sides"])
	return JSON.stringify(rules).sha256_text()

func final_stop() -> int:
	return first()+job()[5].size()-1

func queue_at(at: int) -> Array:
	if at<first() or at>final_stop():
		return []
	return job()[5][at-first()].duplicate()

func boarding_party() -> Array:
	return queue_at(first())

func total_passengers() -> int:
	var total := 0
	for rider: int in job()[4]:
		if rider>=first() and rider<=final_stop():
			total+=1
	for group: Array in job()[5]:
		for rider: int in group:
			if rider<=final_stop():
				total+=1
	return total

func snapshot() -> Dictionary:
	var state:=super.snapshot()
	state["service"]=true
	return state

func restore(data: Dictionary) -> bool:
	if data.get("service")!=true or not _integer(data.get("stop"),first(),final_stop()) or not _integer(data.get("delivered"),0,total_passengers()):
		return false
	var at:=int(data["stop"])
	var board_data: Variant=data.get("cells")
	var wait_data: Variant=data.get("waiting")
	if not board_data is Array or not wait_data is Array or board_data.size()!=12 or wait_data.size()>queue_at(at).size():
		return false
	var paired_dest:=_paired_destination(at)
	if paired_dest>=0:
		var linked_waiting:=0
		for value: Variant in wait_data:
			if _integer(value,paired_dest,paired_dest):
				linked_waiting+=1
		if linked_waiting==1:
			return false
	var manifest := [0,0,0,0,0,0,0,0]
	for rider: int in job()[4]:
		if rider>=0: manifest[rider]+=1
	for platform in range(first(),at+1):
		for rider: int in queue_at(platform):
			manifest[rider]+=1
	var present := [0,0,0,0,0,0,0,0]
	for value: Variant in board_data+wait_data:
		if not _integer(value,-1,7): return false
		if int(value)>=0: present[int(value)]+=1
	var arrived:=0
	for i in range(at):
		arrived+=manifest[i]
		manifest[i]=0
	if present[at]==0:
		arrived+=manifest[at]
		manifest[at]=0
	if present!=manifest or arrived!=int(data["delivered"]):
		return false
	return super.restore(data)

# Same forecast coordinates as a relocation: blocked riders on this and the next platform.
# Both previews operate on a copy; they never consume a queue place or a ticket.
func _paired_destination(at: int) -> int:
	if job().size()<7:
		return -1
	return int(job()[6].get(at,-1))

func is_paired(queue_index: int) -> bool:
	return queue_index>=0 and queue_index<waiting.size() and waiting[queue_index]==_paired_destination(stop)

# An edge anchor is unambiguous. From the middle choose the left seat
# first, and show that same actual partner when the player aims.
func pair_partner(queue_index: int, target: int) -> int:
	if phase()!="load" or not is_paired(queue_index) or not _valid_cell(target) or cells[target]!=EMPTY:
		return -1
	if target%3>0 and cells[target-1]==EMPTY:
		return target-1
	if target%3<2 and cells[target+1]==EMPTY:
		return target+1
	return -1

func board(target: int, queue_index: int=0) -> bool:
	if not is_paired(queue_index):
		return super.board(target,queue_index)
	var neighbor:=pair_partner(queue_index,target)
	var destination: int=waiting[queue_index]
	if neighbor<0 or waiting.count(destination)!=2:
		return false
	waiting.remove_at(queue_index)
	waiting.erase(destination)
	cells[target]=destination
	cells[neighbor]=destination
	return true

func _proposed_board(queue_index: int, target: int) -> Array:
	if phase()!="load" or not _valid_cell(target) or cells[target]!=EMPTY or queue_index<0 or queue_index>=waiting.size():
		return []
	var board_after:=cells.duplicate()
	board_after[target]=waiting[queue_index]
	if is_paired(queue_index):
		var partner:=pair_partner(queue_index,target)
		if partner<0:
			return []
		board_after[partner]=waiting[queue_index]
	return board_after


func forecast_board(queue_index: int, target: int) -> Vector2i:
	var board_after:=_proposed_board(queue_index,target)
	if board_after.is_empty():
		return Vector2i(-1,-1)
	return Vector2i(blocked_on(stop,board_after),blocked_on(stop+1,board_after) if stop<final_stop() else -1)

func forecast_exit_paths(queue_index: int, target: int) -> Dictionary:
	if stop>=final_stop():
		return {}
	var board_after:=_proposed_board(queue_index,target)
	return {} if board_after.is_empty() else preview(stop+1,board_after)

# A shift can be signed off after using its recovery margin, but mastering it
# means matching the best certified relocation count. Counts don't depend on time.
const BEST_MOVES := [0,1,1,2,2]

func outlook() -> Dictionary:
	var par: int=BEST_MOVES[job_id]
	return {
		"served":delivered,
		"due":total_passengers(),
		"platform":stop-first()+1,
		"platforms":final_stop()-first()+1,
		"tickets":remaining(),
		"best_moves":par,
		"badge":(2 if moves<=par else 1) if finished else 0,
	}
