extends SceneTree

const Shift = preload("res://scripts/shift.gd")
var visited := {}

# Prove the authored optimum by rejecting every completion under its par,
# using the same model commands as the player. A search at par isn't needed;
# shift_certificates.gd independently replays the known winning route.
func can_beat(service: Shift, limit: int) -> bool:
	if service.finished:
		return true
	var signature := "%s|%s|%s|%s" % [service.stop,str(service.cells),str(service.waiting),service.moves]
	if visited.has(signature):
		return false
	visited[signature]=true
	var state := service.snapshot()
	if service.depart():
		if can_beat(service,limit):
			return true
		service.restore(state)
	var empty: Array[int]=[]
	for i in range(service.cells.size()):
		if service.cells[i]<0:
			empty.append(i)
	if service.phase()=="load":
		var checked := {}
		for q in range(service.waiting.size()):
			if checked.has(service.waiting[q]):
				continue
			checked[service.waiting[q]]=true
			for i: int in empty:
				if service.board(i,q):
					if can_beat(service,limit):
						return true
					service.restore(state)
	if service.moves<limit:
		for i in range(service.cells.size()):
			if service.cells[i]<0:
				continue
			for j: int in empty:
				if service.move(i,j):
					if can_beat(service,limit):
						return true
					service.restore(state)
	return false

func _initialize() -> void:
	var service := Shift.new()
	var checked := 0
	for id in range(Shift.SERVICES.size()):
		service.configure(id)
		var par: int=service.outlook()["best_moves"]
		if par==0:
			continue
		visited.clear()
		if can_beat(service,par-1):
			printerr("Service %d has a shortcut under its authored target" % id)
			quit(1)
			return
		checked+=visited.size()
	print("Service mastery: minimal relocation targets confirmed against %d reachable states" % checked)
	quit()
