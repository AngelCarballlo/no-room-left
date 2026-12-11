extends SceneTree
var game
var failures := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func press(where: Vector2, down: bool) -> void:
	var e:=InputEventMouseButton.new()
	e.pressed=down
	e.position=where
	e.global_position=where
	e.button_index=MOUSE_BUTTON_LEFT
	root.push_input(e,true)

func click(where: Vector2) -> void:
	press(where,true)
	press(where,false)

func hover(where: Vector2) -> void:
	var e:=InputEventMouseMotion.new()
	e.position=where
	e.global_position=where
	e.button_mask=MOUSE_BUTTON_MASK_LEFT
	root.push_input(e,true)

func seat(i: int) -> Vector2:
	var point:Vector2=game.carriage.camera.unproject_position(game.carriage.spot(i)+Vector3(0,.14 if game.route.cells[i]==-1 else .43,0))
	return game.view.position+point

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func depart() -> void:
	click(Vector2(194,790))
	await frames(19)

func choose_queue(index: int, target: int) -> void:
	await frames(2)
	var card: Control=game.pending.get_child(index)
	click(card.global_position+card.size*.5)
	click(seat(target))

func photo(name: String) -> void:
	var out:=OS.get_environment("EXPRESS_PROOF")
	if not out.is_empty():
		DirAccess.make_dir_recursive_absolute(out)
		expect(root.get_texture().get_image().save_png(out.path_join(name+".png"))==OK,"Save runtime screenshot "+name)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(2)
	click(seat(4))
	var classic:Dictionary=game.route.snapshot()
	click(Vector2(264,62))
	await frames(1)
	click(Vector2(307,210))
	await frames(2)
	expect(game.express_selected and game.dispatch_list.get_child_count()==6,"Express is opt-in in the visible menu for six turns")
	photo("01-express-menu")
	click(Vector2(181,344))
	await frames(2)
	var initial:Dictionary=game.route.snapshot()
	expect(game.route.express and game.route.waiting.size()==3 and game.route.express_limit()==3,"Real job adds a third rider and publishes a visible three-step condition")
	press(seat(4),true)
	hover(seat(0))
	await frames(2)
	expect("≤3 pasos" in game.forecast_hint and game.route.snapshot()==initial,"Drag preview exposes the limit before spending a move")
	photo("02-express-forecast")
	press(seat(0),false)
	await depart()
	await choose_queue(0,1)
	await choose_queue(1,4)
	await choose_queue(0,5)
	await depart()
	var wrong:Dictionary=game.route.snapshot()
	expect(game.route.blocked()==0 and game.route.connection_late_count()==1,"This layout clears all doors normally but one passenger takes four steps")
	await depart()
	expect(game.route.snapshot()==wrong and game.status.text=="Enlace demasiado lejos" and game.undo.visible,"Missed transfer names the exact rule and stays reversible")
	photo("03-failed-connection")
	click(Vector2(344,182))
	expect(game.route.stop==1,"Actual undo can return to the first stop")
	click(Vector2(345,70))
	click(Vector2(195,517))
	await frames(3)
	expect(game.route.snapshot()==initial and game.route.express,"Visible restart restores selected Express contract")
	click(seat(4))
	click(seat(1))
	await depart()
	await choose_queue(1,0)
	await choose_queue(0,4)
	await choose_queue(0,5)
	await depart()
	await depart()
	expect(game.route.finished and game.route.delivered==6 and game.express_marks.has("1") and not game.dispatch_marks.has("1"),"A different seat plan makes all express connections and stores a separate record")
	photo("04-express-won")
	click(Vector2(264,62))
	await frames(1)
	click(Vector2(267,648))
	expect(game.route.snapshot()==classic,"Returning to classic keeps its playable state")
	print("Playable Godot express contract: ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
