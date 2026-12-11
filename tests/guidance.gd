extends SceneTree

var fails := 0

func _initialize() -> void:
	call_deferred("_exercise")

func expect(ok: bool, clue: String) -> void:
	if not ok:
		fails+=1
		printerr("FAIL: ",clue)

func _exercise() -> void:
	var game=load("res://main.tscn").instantiate()
	root.size=Vector2i(390,844)
	root.add_child(game)
	await process_frame
	game.testing=true
	game._choose_shift(0)
	if not game.has_method("_boarding_guidance"):
		expect(false,"the playable service gives direct safe-seat hints before the first move")
		quit(1)
		return
	expect(game.status.text.begins_with("Deja bajar"),"first screen directly names its next physical action")
	expect(game.track.station_names[3]=="Muelle" and game.track.station_names[4]=="Ribera","the service map matches ticket names without opening a different menu")
	game.reduced=true
	game._depart()
	var before:Dictionary=game.route.snapshot()
	expect(game.route.phase()=="load" and game.status.text.begins_with("Sube:"),"the same space says who to board next")
	var waiter: Node3D=game.carriage.queue_vis.get_child(1)
	var pin: Vector2=game.carriage.camera.unproject_position(waiter.global_position+Vector3(0,.45,0))
	game._grab(pin,1)
	expect(game.selected_queue==1 and game.route.snapshot()==before,"tapping the physical waiting traveler selects the same ticket")
	game._choose_waiting(0)
	var states:Dictionary=game._boarding_guidance()
	expect(states.has(3) and states[3]==1 and not states.has(10),"a safe seat is marked and an occupied seat is never marked")
	expect(game.route.snapshot()==before,"the markings operate on a copy")
	game._tap(3)
	var second:Dictionary=game._boarding_guidance()
	expect(second.get(4,0)==-1 and second.get(7,0)==1,"one unsafe and one safe seat stay visually distinct")
	expect(game.hint.text.contains("Triángulo naranja"),"name the actual warning separately from the destination symbol")
	var manifest=game.route.snapshot()
	expect(game.carriage.waiting_visual_count()==1,"only the actual waiter remains visible at the track")
	expect(game.route.snapshot()==manifest,"visual guidance cannot spend a ticket")
	game._tap(4)
	expect(game.hint.text.contains("Muelle") and game.hint.text.contains("sin salida") and not game.ready_button.disabled,"the warning remains visible after a risky choice without blocking departure")
	game._undo()
	game._tap(7)
	expect(game.ready_button.text.begins_with("Cierra y sal"),"learn the departure action after the platform clears")
	expect(game.carriage.waiting_visual_count()==0,"no phantom queue after all board")
	game.queue_free()
	await process_frame
	if fails==0:
		print("PASS: real phase language, visible waiters and safe seat guidance from the real forecast")
	quit(0 if fails==0 else 1)
