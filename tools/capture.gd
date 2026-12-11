extends SceneTree

var game
var out := ""

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	out=OS.get_environment("CAPTURE_DIR")
	if out.is_empty(): out="res://build/captures"
	DirAccess.make_dir_recursive_absolute(out)
	root.size=Vector2i(780,1688)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await _settle(13)
	game.route_button.pressed.emit()
	await _snap("selector-check")
	game.route_list.get_child(1).pressed.emit()
	if not _expect(game.route.line_id=="ribera" and game.carriage.biome==0,"Selector opens Ribera in sun"):
		return
	await tap(3)
	await tap(4)
	await tap(6)
	await advance()
	await tap(0)
	await _snap("01-sol")
	await tap(7)
	await tap(11)
	await advance()
	await tap(1)
	if not _expect(game.route.stop==2 and game.route.blocked()==2 and game.carriage.biome==1 and game.route.allowed_doors()==[5,8],"Two travelers are next to the closed left platform, actual rain"):
		return
	await _snap("02-lluvia")
	var stable: Dictionary=game.route.snapshot()
	for example in [0,5,2]:
		game.carriage.weather(example,false)
		if not _expect(game.route.snapshot()==stable,"Weather does not change board, queue, route or score"):
			return
	game.ready_button.pressed.emit()
	if not _expect(game.route.snapshot()==stable and game.undo.visible,"Blocked departure preserves entire snapshot and undo is reachable"):
		return
	await tap(4)
	await _snap("move_000")
	_tap_input(10)
	for j in range(1,20):
		await RenderingServer.frame_post_draw
		if j%2==1: _save("move_%03d" % j)
	if not _expect(game.route.cells[10]==3 and game.route.moves==1 and game.route.blocked()==0,"Projected move opens the permitted right-hand door"):
		return
	game.undo.pressed.emit()
	if not _expect(game.route.snapshot()==stable and game.route.blocked()==2,"Undo restores the exact state and preview"):
		return
	await tap(4)
	await tap(10)
	await advance()
	await tap(7)
	await tap(2)
	await advance()
	await advance()
	if not _expect(game.route.stop==5 and game.carriage.biome==2,"Snow stage is part of the actual route"):
		return
	game.peek_button.pressed.emit()
	await _snap("03-nieve")
	game.route_button.pressed.emit()
	game.route_list.get_child(2).pressed.emit()
	game.reduced=true
	var data: Dictionary=JSON.parse_string(FileAccess.get_file_as_string("res://tests/mastery-routes.json"))
	for turn: Array in data["cumbre"]:
		for act: Array in turn:
			if act[0]=="m": _tap_input(int(act[1]))
			_tap_input(int(act[-1]))
		game.ready_button.pressed.emit()
		await _settle(1)
	if not _expect(game.route.finished and game.route.medal()==3 and game.best==1600 and game.records.has("cumbre") and not game.records.has("ribera"),"Cumbre mastery from actual projected input with independent record"):
		return
	await _snap("04-terminal")
	root.size=Vector2i(640,1136)
	await _snap("narrow-check")
	game.route_button.pressed.emit()
	game.route_list.get_child(1).pressed.emit()
	if not _expect(game.route.stop==5 and game.route.line_id=="ribera" and game.best==0,"Switching lines resumes the original journey and its own score"):
		return
	await _cover()
	print("Playable Godot capture checks: PASS")
	quit(0)

func _tap_input(index: int) -> void:
	var local: Vector2=game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	if game.carriage.hit(local)!=index:
		push_error("Cell hit ambiguity: %d" % index)
	var event:=InputEventMouseButton.new()
	event.position=local
	event.button_index=MOUSE_BUTTON_LEFT
	event.pressed=true
	game._hit(event)
	event.pressed=false
	game._hit(event)

func tap(index: int) -> void:
	_tap_input(index)
	await _settle(11)

func advance() -> void:
	game.ready_button.pressed.emit()
	for _i in range(21):
		await RenderingServer.frame_post_draw
		if not game.busy:
			break

func _settle(count: int) -> void:
	for _i in range(count):
		await RenderingServer.frame_post_draw

func _snap(name: String) -> void:
	await _settle(3)
	_save(name)

func _save(name: String) -> void:
	root.get_texture().get_image().save_png(out.path_join(name+".png"))

func _expect(ok: bool, what: String) -> bool:
	if not ok:
		printerr("Capture failed: ",what)
		quit(1)
	return ok

func _cover() -> void:
	game.carriage.weather(0,true)
	game.carriage.exterior.hide()
	game.carriage.setup([2,4,5,2,4,3,-1,6,-1,7,5,-1])
	game.view.stretch=false
	var tile: SubViewport=game.carriage.get_viewport()
	tile.size=Vector2i(1024,1024)
	game.carriage.camera.size=11.6
	await _settle(5)
	tile.get_texture().get_image().save_png(out.path_join("cover-raw.png"))
